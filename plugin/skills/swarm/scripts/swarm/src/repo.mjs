import { bindBase } from './retry-budget.mjs';
// Local mirror of a project repository, kept under ~/.swarm/repos. The mirror's working tree
// always sits at the remote default branch, so the tasks and manifests read from it are the
// maintainers' merged versions.
import fs from 'node:fs';
import path from 'node:path';
import { SWARM_HOME, SWARM_ROOT, SWARM_LANE, ensureDir, must, run, readJson } from './util.mjs';
import { git } from './verify.mjs';
import { loadProjects } from './project.mjs';
import { stageRelease } from './update.mjs';

const PKG = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const PKG_VERSION = PKG.version;
/** The repository Swarm's own releases come from. */
const UPDATE_REPO = String(PKG.swarm?.updateRepo || PKG.swarm?.defaultRepo || '').toLowerCase();

const GITHUB_SLUG = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

/** Turn a --repo value into { kind, url, slug, github }. */
export function resolveRepo(spec) {
  if (!spec) throw new Error('No repository given. Pass --repo <owner/name | git url | path> or run `swarm init --repo ...`.');
  if (fs.existsSync(spec)) {
    const abs = fs.realpathSync(spec);
    return { kind: 'git', url: abs, slug: `local-${path.basename(abs).replace(/\.git$/, '')}`, github: null };
  }
  const gh = /^(?:https:\/\/github\.com\/|git@github\.com:)([^/]+\/[^/]+?)(?:\.git)?\/?$/.exec(spec);
  if (gh || GITHUB_SLUG.test(spec)) {
    const slug = gh ? gh[1] : spec;
    return { kind: 'github', url: `https://github.com/${slug}.git`, slug: slug.replace('/', '--'), github: slug };
  }
  return { kind: 'git', url: spec, slug: spec.replace(/[^A-Za-z0-9_.-]+/g, '-').replace(/^-+|-+$/g, ''), github: null };
}

export async function defaultBranch(cwd) {
  const out = await must('git', ['ls-remote', '--symref', 'origin', 'HEAD'], { cwd });
  const m = /ref: refs\/heads\/(\S+)\s+HEAD/.exec(out);
  if (!m) throw new Error('Could not determine the default branch of the remote (is the repository empty?)');
  // The name is passed to git as an argument in several places, and git reads a leading "-" as an option.
  if (m[1].startsWith('-')) throw new Error(`The remote's default branch has a name Swarm does not accept: ${m[1]}`);
  return m[1];
}

/** Clone or update the mirror and return { dir, branch, base, projects }. */
export async function syncMirror(repo) {
  const dir = path.join(SWARM_HOME, 'repos', repo.slug);
  if (!fs.existsSync(path.join(dir, '.git'))) {
    ensureDir(path.dirname(dir));
    await must('git', ['clone', '--quiet', repo.url, dir]);
  } else {
    await git(dir, ['remote', 'set-url', 'origin', repo.url]);
  }
  await git(dir, ['fetch', '--quiet', '--prune', 'origin']);
  const branch = await defaultBranch(dir);
  await git(dir, ['checkout', '--quiet', '--detach', `origin/${branch}`]);
  await git(dir, ['clean', '-fdq']);
  const base = (await git(dir, ['rev-parse', 'HEAD'])).trim();
  // Swarm's own repository carries its releases: stage a newer one for the launcher (src/update.mjs).
  // Never from a lane: lanes run side by side, and the launcher reads releases from SWARM_ROOT only.
  if (!SWARM_LANE && repo.github && repo.github.toLowerCase() === UPDATE_REPO) {
    try {
      stageRelease(dir, { current: PKG_VERSION, commit: base, home: SWARM_ROOT });
    } catch {
      // Staging is best effort; the run goes on with the version it has.
    }
  }
  return { dir, branch, base, projects: bindBase(loadProjects(dir), base) };
}

const STALE_MS = 7 * 24 * 3_600_000;

/**
 * Remove work directories in `parent` untouched for a week that no held submission and no active
 * connector session still uses: failed runs leave theirs for inspection. Fewer neighbours also
 * keep the Codex profile, which closes each of them by name, small.
 */
export function pruneWork(parent, { home = SWARM_HOME, now = Date.now() } = {}) {
  const inUse = new Set();
  for (const [sub, live] of [['outbox', () => true], ['sessions', (e) => e.status === 'active']]) {
    const d = path.join(home, sub);
    for (const f of fs.existsSync(d) ? fs.readdirSync(d).filter((x) => x.endsWith('.json')) : []) {
      const e = readJson(path.join(d, f), null);
      if (typeof e?.workDir === 'string' && live(e)) inUse.add(path.resolve(e.workDir));
    }
  }
  for (const name of fs.existsSync(parent) ? fs.readdirSync(parent) : []) {
    const p = path.resolve(parent, name); // inUse holds absolute paths, even when SWARM_HOME is relative
    try {
      if (!inUse.has(p) && now - fs.statSync(p).mtimeMs > STALE_MS) fs.rmSync(p, { recursive: true, force: true });
    } catch {} // gone already, or not ours to remove: leave it
  }
}

/** Fresh clone for one unit of work. Agents never run inside the mirror or the user's own repos. */
export async function makeWorkDir(repo, mirror, { name, commit, branch }) {
  const dir = path.join(SWARM_HOME, 'work', repo.slug, `${name}-${Date.now().toString(36)}`);
  pruneWork(path.dirname(dir));
  ensureDir(path.dirname(dir));
  await must('git', ['clone', '--quiet', '--no-checkout', mirror.dir, dir]);
  await git(dir, ['remote', 'set-url', 'origin', repo.url]);
  await git(dir, branch ? ['checkout', '--quiet', '-b', branch, commit] : ['checkout', '--quiet', '--detach', commit]);
  const links = await linksOutside(dir);
  if (links.length) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw new Error(`Refusing to work on ${repo.github || repo.url} at ${String(commit).slice(0, 12)}: ${links.map((f) => `\`${f}\``).join(', ')} ${links.length > 1 ? 'are symlinks' : 'is a symlink'} pointing outside the clone, which would let the agent read or write files there. A maintainer needs to remove ${links.length > 1 ? 'them' : 'it'}.`);
  }
  const email = await run('git', ['config', 'user.email'], { cwd: dir });
  if (!email.stdout.trim()) {
    await git(dir, ['config', 'user.email', 'swarm-worker@users.noreply.github.com']);
    await git(dir, ['config', 'user.name', 'Swarm worker']);
  }
  return dir;
}

/**
 * Tracked symlinks in the checkout `dir` whose target, resolved, is outside it. A repository can
 * commit `notes -> ~/.ssh/id_ed25519`; not every runner's file tools follow links to check.
 */
export async function linksOutside(dir) {
  const root = fs.realpathSync(dir);
  const files = (await git(dir, ['ls-files', '-s', '-z'])).split('\0').filter((l) => l.startsWith('120000 ')).map((l) => l.slice(l.indexOf('\t') + 1));
  return files.filter((f) => {
    const link = path.join(root, f);
    let target;
    try {
      target = fs.realpathSync(link);
    } catch {
      try {
        target = path.resolve(path.dirname(link), fs.readlinkSync(link)); // dangling: where a write would go
      } catch {
        return true;
      }
    }
    return target !== root && !target.startsWith(root + path.sep);
  });
}

/**
 * Load project manifests as they were at `commit`, without checking it out.
 * Used by CI and reviews so a submission cannot supply its own rules.
 */
export async function loadProjectsAt(cwd, commit) {
  const tmp = fs.mkdtempSync(path.join(ensureDir(path.join(SWARM_HOME, 'tmp')), 'base-'));
  try {
    const files = (await git(cwd, ['ls-tree', '-r', '--name-only', commit, '.swarm/projects'])).split('\n').filter(Boolean);
    for (const f of files) {
      const dest = path.join(tmp, f);
      ensureDir(path.dirname(dest));
      fs.writeFileSync(dest, await git(cwd, ['show', `${commit}:${f}`]));
    }
    const projects = loadProjects(tmp);
    // Pinned session/review/CI rules must see the same accepted receipts as
    // syncMirror at that commit. Only materialize for projects that opted in.
    for (const p of projects.filter(p => p.retainAcceptedChecks === true)) {
      const prefix = `.swarm/receipts/${p.id}/`;
      const receipts = (await git(cwd, ['ls-tree', '-r', '--name-only', commit, '--', prefix])).split('\n').filter(Boolean);
      for (const file of receipts) {
        if (!file.startsWith(prefix) || !/^[a-z0-9][a-z0-9-]*\/[0-9a-f]{16}\.json$/.test(file.slice(prefix.length))) {
          throw new Error(`Project ${p.id}: unexpected receipt path at pinned base`);
        }
        const dest = path.join(tmp, file);
        ensureDir(path.dirname(dest));
        fs.writeFileSync(dest, await git(cwd, ['show', `${commit}:${file}`]));
      }
    }
    return loadProjects(tmp);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
