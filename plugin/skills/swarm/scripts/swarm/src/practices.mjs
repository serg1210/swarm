// Compare untrusted manifests as data. Only the CLI talks to the public registry.
import { gtr, minVersion, satisfies, valid } from './vendor/semver.mjs';

const sections = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'];
const others = new Map([['requirements.txt', 'pypi'], ['pyproject.toml', 'pypi'], ['go.mod', 'go'], ['Cargo.toml', 'cargo']]);
const basename = file => file.split('/').at(-1);
const record = value => value && typeof value === 'object' && !Array.isArray(value);
const own = (obj, key) => obj && Object.hasOwn(obj, key) ? obj[key] : undefined;
export const isManifest = file => basename(file) === 'package.json' || others.has(basename(file));
export const isTestFile = file => /(^|\/)(test|tests|__tests__)\//.test(file) || /\.(test|spec)\.[^/]+$/.test(file);
const npmName = name => typeof name === 'string' && name.length <= 214 && /^(?:@[a-z0-9~-][\w.~-]*\/)?[a-z0-9~-][\w.~-]*$/i.test(name);

// A name allow-list grants access only to registry packages. Other sources
// require an explicit unrestricted task. Never dereference a spec as a URL.
export function resolveSpec(name, spec) {
  const s = String(spec ?? '').trim();
  const alias = /^npm:((?:@[^/@\s]+\/)?[^/@\s]+)(?:@(.*))?$/i.exec(s);
  if (alias && npmName(alias[1]) && !/[\\/:]/.test(alias[2] || '')) {
    return { source: 'registry', pkg: alias[1], version: alias[2] || 'latest', alias: true };
  }
  if (/^(?:file:|link:|\.|[a-z]:|~\/|\/)|\\|\.(?:tgz|tar|tar\.gz)$/i.test(s)) return { source: 'path' };
  if (/[:/]|^\$/.test(s) || !npmName(name)) return { source: 'url' };
  return { source: 'registry', pkg: name, version: s };
}

function npmEntries(text) {
  const out = new Map();
  if (text === undefined) return out;
  const doc = JSON.parse(text.replace(/^\uFEFF/, ''));
  if (!record(doc)) throw new Error('invalid manifest');
  function visit(section, obj, parents = []) {
    if (!record(obj) || parents.length > 100) throw new Error('invalid dependency map');
    const indirect = section === 'overrides' || section === 'resolutions';
    for (const [key, spec] of Object.entries(obj)) {
      const path = [...parents, key];
      if (indirect && record(spec)) {
        visit(section, spec, path);
        continue;
      }
      if (typeof spec !== 'string' || !key) throw new Error('invalid dependency entry');
      const selector = key === '.' && parents.length ? parents.at(-1) : key;
      const name = indirect ? selector.match(/(?:^|\/)((?:@[^/]+\/)?[^/@]+)(?:@[^/]*)?$/)?.[1] : key;
      if (!name) throw new Error('invalid selector');
      // Preserve the section and every parent. A devDependency can coexist with
      // an unchanged dependency of the same name, as can nested overrides.
      out.set(JSON.stringify([section, ...path]), { name, spec, via: section });
    }
  }
  for (const section of [...sections, 'overrides', 'resolutions']) {
    if (Object.hasOwn(doc, section)) visit(section, doc[section]);
  }
  return out;
}

function kindOf(old, next) {
  if (!next) return 'removed';
  if (!old) return 'added';
  const a = resolveSpec(old.name, old.spec), b = resolveSpec(next.name, next.spec);
  if (a.source !== 'registry' || b.source !== 'registry' || a.pkg !== b.pkg || a.alias !== b.alias) return 'added';
  return 'changed';
}

export function dependencyChanges({ before = {}, after = {} }) {
  const changes = [];
  for (const file of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const previous = own(before, file), current = own(after, file);
    if (previous === current || !isManifest(file)) continue;
    const ecosystem = others.get(basename(file));
    if (ecosystem) {
      changes.push({ file, ecosystem, kind: 'touched', name: null, from: null, to: null });
      continue;
    }
    let a, b;
    try {
      a = npmEntries(previous);
      b = npmEntries(current);
    } catch {
      changes.push({ file, ecosystem: 'npm', kind: 'invalid' });
      continue;
    }
    for (const key of new Set([...a.keys(), ...b.keys()])) {
      const old = a.get(key), next = b.get(key);
      if (old?.spec === next?.spec) continue;
      const { name, via } = next || old;
      changes.push({ ecosystem: 'npm', file, name, via, kind: kindOf(old, next), from: old?.spec ?? null, to: next?.spec ?? null });
    }
  }
  const cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;
  return changes.sort((a, b) => cmp(a.file, b.file) || cmp(a.name, b.name));
}

const clean = value => String(value).replace(/\p{C}/gu, ' ').slice(0, 220);

function versionFacts(version, latest) {
  const spec = version === 'latest' ? latest : version;
  // Limit work on untrusted ranges and handle unresolved distribution tags.
  if (typeof spec !== 'string' || spec.length > 4096) return {};
  try {
    const lowest = minVersion(spec);
    const current = valid(latest);
    const major = current && Number(current.split('.')[0]);
    const reachesLatest = Boolean(current) && satisfies(current, spec);
    return {
      exact: valid(spec.replace(/^=\s*/, '')),
      lowest: lowest?.version,
      reachesLatest,
      // Check both boundaries. A union can explicitly admit a prerelease
      // of the current major while excluding its first stable release.
      outdated: !reachesLatest && lowest && lowest.major < major &&
        gtr(major + '.0.0', spec) && gtr(major + '.0.0-0', spec),
    };
  } catch {
    return {};
  }
}

export function checkPractices({ changes = [], files = [], task = {}, registry = {}, now = new Date() }) {
  const findings = [];
  const add = (level, code, message) => findings.push({ level, code, message: clean(message) });
  const cutoff = new Date(now);
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 2);
  for (const ch of changes) {
    const where = ch.file + (ch.via ? ' (' + ch.via + ')' : '');
    if (ch.kind === 'invalid') {
      add('fail', 'invalid-manifest', 'Cannot parse the manifest or dependency map in ' + where);
      continue;
    }
    if (ch.kind === 'removed') continue;
    if (ch.ecosystem !== 'npm' || ch.kind === 'touched') {
      add('info', 'registry-unchecked', 'Review the changed ' + ch.ecosystem + ' manifest in ' + where);
      continue;
    }
    const target = resolveSpec(ch.name, ch.to);
    const { pkg, version } = target;
    const label = pkg || (npmName(ch.name) ? ch.name : 'unrecognized package') + ' (non-registry source)';
    const rule = task.dependencies;
    if (ch.kind === 'added' && rule !== true && !(pkg && Array.isArray(rule) && rule.includes(pkg))) {
      add('fail', 'unexpected-dependency', 'Remove the unapproved dependency ' + label + ' in ' + where);
    }
    const info = pkg && own(registry.npm, pkg);
    if (!info) {
      add('info', 'registry-unchecked', 'No registry check for ' + label + ' in ' + where);
      continue;
    }
    const { exact, lowest, reachesLatest, outdated } = versionFacts(version, info.latest);
    if (exact && own(info.deprecated, exact)) add('fail', 'deprecated-dependency', pkg + '@' + exact + ' is deprecated. Choose a supported version.');
    // A range ("^2.88.2", npm's default) that reaches a deprecated latest version can install it.
    else if (reachesLatest && own(info.deprecated, info.latest)) add('fail', 'deprecated-dependency', pkg + ' is deprecated, up to its latest version ' + info.latest + '. Choose another package.');
    else if (lowest && lowest !== exact && own(info.deprecated, lowest)) add('warn', 'deprecated-dependency', pkg + '@' + lowest + ', the lowest version this range allows, is deprecated.');
    if (outdated) {
      add('warn', 'outdated-dependency', pkg + ' targets an older major than ' + info.latest);
    }
    if (Date.parse(own(info.published, info.latest)) < cutoff.getTime()) {
      add('warn', 'stale-dependency', pkg + ' last published its latest version over two years ago.');
    }
    if (!lowest) add('info', 'registry-unchecked', 'Check the installed version of ' + pkg);
  }
  const paths = files.map(f => typeof f === 'string' ? f : f.file);
  const docs = file => /(^|\/)docs?\/|\.(md|mdx|rst|txt)$/i.test(file);
  if (paths.some(f => !docs(f) && !isTestFile(f)) && !paths.some(isTestFile)) {
    add('warn', 'untested-change', 'No test changed. Add a regression test or explain the existing coverage.');
  }
  return { findings };
}

export function practicesSection(findings) {
  if (!findings?.length) return '';
  const order = { fail: 0, warn: 1, info: 2 };
  const rows = [...findings].sort((a, b) => order[a.level] - order[b.level]).slice(0, 6);
  const lines = rows.map(f => '- **' + f.level + '** ' + f.code + ' — ' + clean(f.message).replace(/[^a-z0-9 .()_/-]/gi, ' '));
  if (rows.length < findings.length) lines.push('- ' + (findings.length - rows.length) + ' more findings in swarm practices');
  return ['## Practice checks', '', ...lines].join('\n');
}

// Keep the findings visible even if the summary fills the board's 6000 characters.
export function withPractices(summary, findings) {
  const section = practicesSection(findings);
  const body = String(summary || '').trim().slice(0, 6000 - section.length - 2).trimEnd();
  return [body, section].filter(Boolean).join('\n\n');
}

export function dependencyRule(task) {
  const rule = task?.dependencies;
  if (rule === true) return 'This task allows new dependencies. Choose maintained packages.';
  if (Array.isArray(rule) && rule.length) return 'This task allows only these new dependencies: ' + rule.join(', ') + '. Use the installed npm package name.';
  return 'This task allows no new dependencies. Do not redirect an existing one to another source.';
}
