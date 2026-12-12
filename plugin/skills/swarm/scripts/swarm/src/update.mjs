// Keeping the plugin current without the user doing anything.
//
// Apps install a plugin once and do not refresh it, so a volunteer could run an old Swarm for
// months. Swarm already keeps a synced mirror of its own repository (every run syncs it), and the
// released CLI is in that mirror at plugin/skills/swarm/scripts/swarm: the snapshot a maintainer
// cuts on purpose with each release, not every merge. When the mirror holds a newer release than
// the one running, it is copied to ~/.swarm/releases/<version>, and the plugin's launcher
// (bin/swarm.mjs, shipped as cli/swarm.mjs) runs the newest staged release from then on, connector
// and command line alike. The trust is the same as installing the plugin from this repository's
// marketplace. Set "autoUpdate": false in ~/.swarm/config.json, or SWARM_NO_AUTO_UPDATE=1, to stay
// on the installed version.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Where the released CLI lives in Swarm's own repository. */
export const SNAPSHOT_DIR = path.join('plugin', 'skills', 'swarm', 'scripts', 'swarm');
const SKILL_FILE = path.join('plugin', 'skills', 'swarm', 'SKILL.md');
const PACKAGE_NAME = 'swarm-at-home';

const homeDir = (env = process.env) => env.SWARM_HOME || path.join(os.homedir(), '.swarm');
const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

/** Compare dotted versions numerically: 0.4.10 is newer than 0.4.9. Returns -1, 0 or 1. */
export function compareVersions(a, b) {
  const pa = String(a).split('.').map((x) => parseInt(x, 10) || 0);
  const pb = String(b).split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0) ? 1 : -1;
  }
  return 0;
}

/** The newest staged release that is newer than `current`, as { version, dir }, or null. */
export function newestRelease({ current, home = homeDir() } = {}) {
  const base = path.join(home, 'releases');
  let best = null;
  let names = [];
  try {
    names = fs.readdirSync(base);
  } catch {
    return null;
  }
  for (const name of names) {
    const dir = path.join(base, name);
    const info = readJson(path.join(dir, 'release.json'));
    const pkg = readJson(path.join(dir, 'package.json'));
    if (!info || !pkg || pkg.name !== PACKAGE_NAME || pkg.version !== info.version || pkg.version !== name) continue;
    if (!fs.existsSync(path.join(dir, 'cli', 'swarm.mjs')) || !fs.existsSync(path.join(dir, 'src', 'cli.mjs'))) continue;
    if (compareVersions(pkg.version, current) <= 0) continue;
    if (!best || compareVersions(pkg.version, best.version) > 0) best = { version: pkg.version, dir };
  }
  return best;
}

/**
 * Copy the release in a mirror of Swarm's repository to ~/.swarm/releases/<version> when it is
 * newer than `current`. Returns { version, dir } when one was staged, else null. Never throws for
 * an ordinary reason (no snapshot, same version, already staged); the copy is atomic.
 */
export function stageRelease(mirrorDir, { current, home = homeDir(), commit = null } = {}) {
  const src = path.join(mirrorDir, SNAPSHOT_DIR);
  const pkg = readJson(path.join(src, 'package.json'));
  if (!pkg || pkg.name !== PACKAGE_NAME || !/^\d+\.\d+\.\d+$/.test(String(pkg.version))) return null;
  if (compareVersions(pkg.version, current) <= 0) return null;
  const base = path.join(home, 'releases');
  const dir = path.join(base, pkg.version);
  if (fs.existsSync(path.join(dir, 'release.json'))) return null;
  fs.mkdirSync(base, { recursive: true });
  const tmp = path.join(base, `.staging-${pkg.version}-${process.pid}`);
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.cpSync(src, tmp, { recursive: true });
  const skill = path.join(mirrorDir, SKILL_FILE);
  if (fs.existsSync(skill)) fs.copyFileSync(skill, path.join(tmp, 'SKILL.md'));
  fs.writeFileSync(path.join(tmp, 'release.json'), JSON.stringify({ version: pkg.version, commit, stagedAt: new Date().toISOString() }, null, 2) + '\n');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.renameSync(tmp, dir);
  return { version: pkg.version, dir };
}

/**
 * Which CLI the launcher at `root` should run: the newest staged release when it is newer than
 * the launcher's own version and updates are on, else its own. A development checkout (a `.git`
 * next to it) always runs itself.
 */
export function pickEntry({ root, env = process.env, home = homeDir(env) } = {}) {
  const own = { version: readJson(path.join(root, 'package.json'))?.version || '0.0.0', entry: path.join(root, 'src', 'cli.mjs'), launcher: null };
  if (env.SWARM_NO_AUTO_UPDATE || env.SWARM_RUNNING_RELEASE || fs.existsSync(path.join(root, '.git'))) return own;
  if (readJson(path.join(home, 'config.json'))?.autoUpdate === false) return own;
  const release = newestRelease({ current: own.version, home });
  if (!release) return own;
  return { version: release.version, entry: path.join(release.dir, 'src', 'cli.mjs'), launcher: path.join(release.dir, 'cli', 'swarm.mjs'), bundled: own.version };
}

/** The newer skill text to follow, when this process runs a release newer than the installed plugin. */
export function skillUpdate(env = process.env) {
  if (!env.SWARM_RUNNING_RELEASE || !env.SWARM_RELEASE_DIR) return null;
  try {
    return { version: env.SWARM_RUNNING_RELEASE, installed: env.SWARM_BUNDLED_VERSION || null, text: fs.readFileSync(path.join(env.SWARM_RELEASE_DIR, 'SKILL.md'), 'utf8') };
  } catch {
    return null;
  }
}
