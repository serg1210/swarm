// Practice checks on a contribution: new dependencies, how current they are, and whether code
// came with tests. Pure functions on plain data: the caller reads the files and fetches registry
// data (the GitHub runner has network; a volunteer's sandbox does not).

const NPM_SECTIONS = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'];
const TWO_YEARS_MS = 2 * 365.25 * 24 * 3600 * 1000;

const base = (file) => file.split('/').pop();

/** The ecosystem a dependency manifest belongs to, or null when the file is not one. */
export function manifestEcosystem(file) {
  const name = base(file);
  if (name === 'package.json') return 'npm';
  if (/^requirements.*\.txt$/.test(name) || name === 'pyproject.toml') return 'pypi';
  if (name === 'go.mod') return 'go';
  if (name === 'Cargo.toml') return 'cargo';
  return null;
}

function npmDeps(text) {
  const json = JSON.parse(text);
  const deps = {};
  for (const section of NPM_SECTIONS) Object.assign(deps, json?.[section] || {});
  return deps;
}

/**
 * Dependencies added, changed or removed between two sets of files (path -> text; a missing
 * path means the file does not exist on that side).
 */
export function dependencyChanges({ before = {}, after = {} }) {
  const changes = [];
  const files = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  for (const file of files) {
    const ecosystem = manifestEcosystem(file);
    if (!ecosystem || before[file] === after[file]) continue;
    if (ecosystem === 'npm') {
      let from, to;
      try {
        from = before[file] == null ? {} : npmDeps(before[file]);
        to = after[file] == null ? {} : npmDeps(after[file]);
      } catch {
        changes.push({ ecosystem, file, name: null, kind: 'touched', from: null, to: null });
        continue;
      }
      for (const name of new Set([...Object.keys(from), ...Object.keys(to)])) {
        const a = from[name] ?? null;
        const b = to[name] ?? null;
        if (a === b) continue;
        changes.push({ ecosystem, file, name, kind: a == null ? 'added' : b == null ? 'removed' : 'changed', from: a, to: b });
      }
    } else {
      changes.push({ ecosystem, file, name: null, kind: 'touched', from: null, to: null });
    }
  }
  return changes.sort((x, y) => x.file.localeCompare(y.file) || (x.name || '').localeCompare(y.name || ''));
}

/** "^1.2.3" -> "1.2.3"; null when the spec names no version (a tag, URL or path). */
export function plainVersion(spec) {
  const m = /\d+(?:\.\d+){0,2}(?:-[0-9A-Za-z.-]+)?/.exec(String(spec ?? ''));
  return m ? m[0] : null;
}

const major = (v) => Number(String(v).split('.')[0]);

export function isTestFile(file) {
  return /(^|\/)(test|tests|__tests__)\//.test(file) || /\.(test|spec)\.[^/]+$/.test(file);
}

// Files that are not code, so changing only them needs no test.
const isDocs = (file) => /(^|\/)docs?\//.test(file) || /^\.(swarm|github)\//.test(file) || /\.(md|mdx|txt|rst)$/i.test(file) || /^(LICENSE|CHANGELOG|NOTICE)/.test(base(file));

function allows(task, name) {
  const allowed = task?.dependencies;
  if (allowed === true) return true;
  return Array.isArray(allowed) && allowed.includes(name);
}

/** Findings for a change: `{ findings: [{ level: fail|warn|info, code, message }] }`. */
export function checkPractices({ changes = [], files = [], task = {}, registry = {}, now = new Date().toISOString() }) {
  const findings = [];
  const add = (level, code, message) => findings.push({ level, code, message });
  for (const ch of changes) {
    const label = ch.name ? `${ch.name}${ch.to ? `@${ch.to}` : ''} in ${ch.file}` : ch.file;
    if (ch.kind === 'removed') continue;
    if (ch.kind === 'added' && !allows(task, ch.name)) {
      add('fail', 'unexpected-dependency', `${label} is a new dependency, and this task does not allow new dependencies${Array.isArray(task?.dependencies) && task.dependencies.length ? ` other than ${task.dependencies.join(', ')}` : ''}. Remove it and use what the project already has.`);
    }
    const info = ch.name ? registry?.[ch.ecosystem]?.[ch.name] : null;
    if (!info) {
      add('info', 'registry-unchecked', ch.kind === 'touched' ? `${ch.file} (${ch.ecosystem}) changed; a human should look at its dependencies.` : `${label}: no ${ch.ecosystem} registry data, so it was not checked for being deprecated or out of date.`);
      continue;
    }
    const version = plainVersion(ch.to);
    const deprecated = version && info.deprecated?.[version];
    if (deprecated) add('fail', 'deprecated-dependency', `${label}: version ${version} is deprecated ("${deprecated}"). Use ${info.latest ? `${ch.name}@${info.latest}` : 'a supported version'} or another package.`);
    if (version && info.latest && major(version) < major(info.latest)) add('warn', 'outdated-dependency', `${label}: the latest version is ${info.latest}, a newer major.`);
    const published = info.latest && info.published?.[info.latest];
    if (published && Date.parse(now) - Date.parse(published) > TWO_YEARS_MS) add('warn', 'stale-dependency', `${label}: its latest version (${info.latest}) was published ${published.slice(0, 10)}, more than two years ago; it may be unmaintained.`);
  }
  const code = files.filter((f) => !isTestFile(f) && !isDocs(f));
  if (code.length && !files.some(isTestFile)) {
    add('warn', 'untested-change', `${code.length} file(s) changed (${code.slice(0, 3).join(', ')}${code.length > 3 ? ', ...' : ''}) but no test file did.`);
  }
  return { findings };
}

/** Feedback for the agent's next attempt when a check fails. */
export function describePractices(findings) {
  const failed = findings.filter((f) => f.level === 'fail');
  return `The change breaks the project's practice checks:\n${failed.map((f) => `- ${f.code}: ${f.message}`).join('\n')}`;
}

/** A short pull request section listing the findings. */
export function practicesSection(findings) {
  const lines = ['### Practice checks', ''];
  if (!findings.length) lines.push('- no findings');
  for (const f of findings) lines.push(`- ${f.level} \`${f.code}\`: ${f.message}`);
  return lines.join('\n');
}

/** The task's dependency rule, in a sentence for the agent. */
export function dependencyRule(task) {
  const d = task?.dependencies;
  if (d === true) return 'This task allows new dependencies. Prefer well-maintained packages, at their current major version, that are not deprecated.';
  if (Array.isArray(d) && d.length) return `This task allows only these new dependencies: ${d.join(', ')}. Use their current major version. Add no others.`;
  return 'Do not add dependencies: this task allows none, and a new one fails the submission.';
}
