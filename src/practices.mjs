// Practice checks on a submission: which dependencies it adds or changes, whether the task allows
// them, what the package registry says about them, and whether code changed without tests.
// Pure functions over plain data: the caller reads files from git and fetches registry data.

const NPM_SECTIONS = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'];
const OTHER_MANIFESTS = [
  [/(^|\/)requirements[^/]*\.txt$/, 'pypi'],
  [/(^|\/)pyproject\.toml$/, 'pypi'],
  [/(^|\/)go\.mod$/, 'go'],
  [/(^|\/)Cargo\.toml$/, 'cargo'],
];
const CODE = /\.(m?[jt]sx?|c[jt]s|py|go|rs|rb|java|kt|swift|c|h|cc|cpp|hpp|cs|php|scala|sh|vue|svelte)$/;
const TWO_YEARS_MS = 2 * 365.25 * 24 * 3600 * 1000;

const isPackageJson = (file) => /(^|\/)package\.json$/.test(file);
const otherEcosystem = (file) => OTHER_MANIFESTS.find(([re]) => re.test(file))?.[1] || null;

/** Files whose text `dependencyChanges` needs on both sides. */
export function isManifest(file) {
  return isPackageJson(file) || Boolean(otherEcosystem(file));
}

export function isTestFile(file) {
  return /(^|\/)(test|tests|__tests__)\//.test(file) || /\.(test|spec)\.[^/]+$/.test(file);
}

/** "@scope/name@1.x" or "**\/name" (an override or resolution key) → "name". */
function packageName(key) {
  const parts = String(key).split('/').filter((p) => p && p !== '**');
  let name = parts.length > 1 && parts.at(-2).startsWith('@') ? parts.slice(-2).join('/') : parts.at(-1) || '';
  const at = name.indexOf('@', 1);
  if (at > 0) name = name.slice(0, at);
  return name;
}

/**
 * What a spec would install: `{ source: 'registry', pkg, version }` for the registry (an alias
 * `npm:other@1` names `other`), `{ source: 'url' }` for git, http and GitHub shorthands, and
 * `{ source: 'path' }` for `file:`, `link:` and relative paths.
 */
export function resolveSpec(name, spec) {
  const s = String(spec ?? '').trim();
  if (/^npm:/.test(s)) {
    const rest = s.slice(4);
    const at = rest.indexOf('@', 1);
    return { source: 'registry', pkg: at > 0 ? rest.slice(0, at) : rest, version: at > 0 ? rest.slice(at + 1) : '', alias: true };
  }
  if (/^(file|link|portal):/.test(s) || /^(\.{0,2}\/|~\/)/.test(s)) return { source: 'path' };
  if (/^[a-z+]+:/i.test(s) && !/^workspace:/.test(s)) return { source: 'url' };
  if (/^[^@\s/][^\s/]*\/[^\s]+$/.test(s)) return { source: 'url' }; // user/repo on GitHub
  return { source: 'registry', pkg: name, version: s };
}

function parseJson(text) {
  try {
    const v = JSON.parse(text);
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

/** Every dependency entry in one package.json: key → { name, spec, via }. */
function npmEntries(text) {
  const doc = parseJson(text ?? '{}');
  const out = new Map();
  for (const section of NPM_SECTIONS) {
    for (const [name, spec] of Object.entries(doc[section] || {})) {
      if (!out.has(name)) out.set(name, { name, spec: String(spec) });
    }
  }
  const walk = (obj, trail) => {
    if (!obj || typeof obj !== 'object') return;
    for (const [k, v] of Object.entries(obj)) {
      if (k === '.') {
        if (trail.length) out.set(`overrides:${trail.join('>')}`, { name: packageName(trail.at(-1)), spec: String(v), via: 'overrides' });
      } else if (v && typeof v === 'object') walk(v, [...trail, k]);
      else out.set(`overrides:${[...trail, k].join('>')}`, { name: packageName(k), spec: String(v), via: 'overrides' });
    }
  };
  walk(doc.overrides, []);
  for (const [k, v] of Object.entries(doc.resolutions || {})) {
    out.set(`resolutions:${k}`, { name: packageName(k), spec: String(v), via: 'resolutions' });
  }
  return out;
}

function changeKind(name, from, to) {
  const a = resolveSpec(name, from);
  const b = resolveSpec(name, to);
  // Pointing an existing name at other code is a new dependency as far as the task is concerned.
  if (b.source !== 'registry') return 'added';
  if (a.source !== 'registry' || a.pkg !== b.pkg) return 'added';
  return 'changed';
}

/**
 * Dependency changes between two snapshots, each mapping file paths to file text (a missing
 * path is a missing file). Sorted by file, then name.
 */
export function dependencyChanges({ before = {}, after = {} }) {
  const changes = [];
  for (const file of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const old = before[file] ?? null;
    const now = after[file] ?? null;
    if (old === now) continue;
    if (isPackageJson(file)) {
      const a = npmEntries(old);
      const b = npmEntries(now);
      for (const key of new Set([...a.keys(), ...b.keys()])) {
        const x = a.get(key);
        const y = b.get(key);
        if (x && y && x.spec === y.spec) continue;
        const name = (y || x).name;
        const kind = !x ? 'added' : !y ? 'removed' : changeKind(name, x.spec, y.spec);
        const via = (y || x).via;
        changes.push({ ecosystem: 'npm', file, name, kind, from: x ? x.spec : null, to: y ? y.spec : null, ...(via ? { via } : {}) });
      }
    } else {
      const ecosystem = otherEcosystem(file);
      if (ecosystem) changes.push({ ecosystem, file, name: null, kind: 'touched', from: null, to: null });
    }
  }
  const key = (ch) => [ch.file, ch.name ?? ''];
  return changes.sort((p, q) => {
    const [a, b] = [key(p), key(q)];
    return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0;
  });
}

/** The lowest concrete version a spec names: "^3.1.0" → "3.1.0", "2" → "2.0.0". */
function versionOf(spec) {
  const m = /(\d+)(?:\.(\d+|x|\*))?(?:\.(\d+|x|\*))?([-+][0-9A-Za-z.+-]+)?/.exec(String(spec || ''));
  if (!m) return null;
  const n = (v) => (v === undefined || v === 'x' || v === '*' ? '0' : v);
  return `${m[1]}.${n(m[2])}.${n(m[3])}${m[4] || ''}`;
}

const major = (v) => Number(String(v || '').split('.')[0]);

function allows(task, pkg) {
  const rule = task?.dependencies;
  if (rule === true) return true;
  return Array.isArray(rule) && pkg != null && rule.includes(pkg);
}

/** Findings for a submission. `registry` is plain data; nothing here touches the network. */
export function checkPractices({ changes = [], files = [], task = {}, registry = {}, now = new Date().toISOString() }) {
  const findings = [];
  const add = (level, code, message) => findings.push({ level, code, message });
  for (const ch of changes) {
    const where = `${ch.file}${ch.via ? ` (${ch.via})` : ''}`;
    if (ch.kind === 'touched') {
      add('info', 'registry-unchecked', `${ch.file} changed; Swarm cannot check ${ch.ecosystem} packages, so a human should look at it`);
      continue;
    }
    if (ch.kind === 'removed') continue;
    const target = resolveSpec(ch.name, ch.to);
    const label = target.source === 'registry' && target.pkg !== ch.name ? `${ch.name} (installs ${target.pkg})` : ch.name;
    if (ch.kind === 'added' && !allows(task, target.source === 'registry' ? target.pkg : null)) {
      const rule = Array.isArray(task?.dependencies) && task.dependencies.length ? `it allows only ${task.dependencies.join(', ')}` : 'it allows none';
      add('fail', 'unexpected-dependency', `${where} adds dependency ${label}@${ch.to}, which the task does not allow (${rule}); remove it`);
    }
    if (target.source !== 'registry') {
      add('info', 'registry-unchecked', `${label} in ${where} comes from ${ch.to}, not the ${ch.ecosystem} registry, so it was not checked`);
      continue;
    }
    const info = registry?.[ch.ecosystem]?.[target.pkg];
    if (!info) {
      add('info', 'registry-unchecked', `no ${ch.ecosystem} registry data for ${target.pkg}, so it was not checked`);
      continue;
    }
    const version = versionOf(target.version);
    const deprecated = version && info.deprecated?.[version];
    if (deprecated) add('fail', 'deprecated-dependency', `${label}@${version} is deprecated: ${deprecated}`);
    if (version && info.latest && major(version) < major(info.latest)) {
      add('warn', 'outdated-dependency', `${label}@${ch.to} is behind the latest major version, ${info.latest}`);
    }
    const published = info.latest && info.published?.[info.latest];
    if (published && Date.parse(now) - Date.parse(published) > TWO_YEARS_MS) {
      add('warn', 'stale-dependency', `${label}: its latest version, ${info.latest}, was published ${published.slice(0, 10)}, over two years ago`);
    }
  }
  const paths = files.map((f) => (typeof f === 'string' ? f : f.file));
  if (paths.some((f) => CODE.test(f) && !isTestFile(f)) && !paths.some(isTestFile)) {
    add('warn', 'untested-change', 'code changed but no test file did; add or update a test that covers the change');
  }
  return { findings };
}

/** A short markdown section for the pull request; empty when there is nothing to say. */
export function practicesSection(findings) {
  if (!findings?.length) return '';
  const order = { fail: 0, warn: 1, info: 2 };
  const rows = [...findings].sort((a, b) => order[a.level] - order[b.level]).map((f) => `- **${f.level}** \`${f.code}\`: ${f.message}`);
  return ['## Practice checks', '', ...rows].join('\n');
}

/** The sentence the worker prompt uses for this task's dependency rule. */
export function dependencyRule(task) {
  const rule = task?.dependencies;
  if (rule === true) return 'This task allows new dependencies; choose current, maintained packages.';
  if (Array.isArray(rule) && rule.length) return `This task allows only these new dependencies: ${rule.join(', ')}. A check fails the change if it adds any other.`;
  return 'This task allows no new dependencies: do not add any, or point an existing one at another package, URL or path. A check fails the change if it does.';
}
