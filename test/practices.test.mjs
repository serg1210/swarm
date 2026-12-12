import test from 'node:test';
import assert from 'node:assert/strict';
import { dependencyChanges, checkPractices, resolveSpec, practicesSection, dependencyRule } from '../src/practices.mjs';
import { fetchRegistry } from '../src/cli.mjs';
import { buildPrompt } from '../src/worker.mjs';

const NOW = '2026-12-12T00:00:00Z';
const pkg = (doc) => JSON.stringify({ name: 'p', ...doc });

test('specs resolve to what npm would install', () => {
  assert.deepEqual(resolveSpec('a', '^1.0.0'), { source: 'registry', pkg: 'a', version: '^1.0.0' });
  assert.equal(resolveSpec('a', 'npm:@evil/x@2.0.0').pkg, '@evil/x');
  assert.equal(resolveSpec('a', 'github:u/r').source, 'url');
  assert.equal(resolveSpec('a', 'u/r').source, 'url');
  assert.equal(resolveSpec('a', '../x').source, 'path');
});

test('an alias is checked against the package it installs, and the allow list uses that name', () => {
  const changes = dependencyChanges({ before: { 'package.json': pkg({ dependencies: { a: '^1.0.0' } }) }, after: { 'package.json': pkg({ dependencies: { a: 'npm:b@1.0.0' } }) } });
  assert.equal(changes[0].kind, 'added');
  const registry = { npm: { b: { latest: '1.0.0', deprecated: { '1.0.0': 'gone' }, published: {} } } };
  const r = checkPractices({ changes, files: ['test/x.test.mjs'], task: { dependencies: ['a'] }, registry, now: NOW });
  assert.deepEqual(r.findings.map((f) => f.code).sort(), ['deprecated-dependency', 'unexpected-dependency']);
});

test('a version bump within the same package is a change, not an addition', () => {
  const changes = dependencyChanges({ before: { 'package.json': pkg({ dependencies: { a: 'npm:b@1' } }) }, after: { 'package.json': pkg({ dependencies: { a: 'npm:b@2' } }) } });
  assert.deepEqual(changes.map((c) => c.kind), ['changed']);
});

test('nested overrides and resolutions name the overridden package', () => {
  const changes = dependencyChanges({
    before: { 'package.json': pkg({}) },
    after: { 'package.json': pkg({ overrides: { y: { '.': '2.0.0', '@s/x@1': '1.0.0' } }, resolutions: { '**/z': '3.0.0' } }) },
  });
  assert.deepEqual(changes.map((c) => [c.name, c.via, c.kind]), [['@s/x', 'overrides', 'added'], ['y', 'overrides', 'added'], ['z', 'resolutions', 'added']]);
});

test('a new package.json and touched manifests are reported', () => {
  const changes = dependencyChanges({ before: {}, after: { 'web/package.json': pkg({ dependencies: { a: '1' } }), 'go.mod': 'module x' } });
  assert.deepEqual(changes.map((c) => [c.file, c.ecosystem, c.kind]), [['go.mod', 'go', 'touched'], ['web/package.json', 'npm', 'added']]);
});

test('the pull request section and the prompt rule', () => {
  assert.equal(practicesSection([]), '');
  assert.match(practicesSection([{ level: 'warn', code: 'untested-change', message: 'm' }]), /## Practice checks[\s\S]*untested-change/);
  assert.match(dependencyRule({}), /no new dependencies/);
  assert.match(dependencyRule({ dependencies: ['zod'] }), /only these new dependencies: zod/);
  assert.match(dependencyRule({ dependencies: true }), /allows new dependencies/);
  const project = { id: 'p', verify: [], protect: [] };
  const task = { ref: 'p/t', title: 'T', body: 'b', paths: ['**'], verify: [], dependencies: ['zod'] };
  assert.match(buildPrompt({ project, task }), /only these new dependencies: zod/);
});

test('registry data is fetched for installed packages, and a failed fetch leaves them unchecked', async () => {
  const asked = [];
  const fetchFn = async (url) => {
    asked.push(url);
    if (url.endsWith('/down')) throw new Error('offline');
    return { ok: true, json: async () => ({ 'dist-tags': { latest: '2.0.0' }, versions: { '1.0.0': { deprecated: 'old' }, '2.0.0': {} }, time: { '2.0.0': '2026-01-01T00:00:00Z' } }) };
  };
  const changes = [
    { ecosystem: 'npm', file: 'package.json', name: 'a', kind: 'added', from: null, to: 'npm:@s/b@1.0.0' },
    { ecosystem: 'npm', file: 'package.json', name: 'down', kind: 'added', from: null, to: '1.0.0' },
    { ecosystem: 'npm', file: 'package.json', name: 'gone', kind: 'removed', from: '1', to: null },
  ];
  const registry = await fetchRegistry(changes, { fetchFn });
  assert.deepEqual(asked, ['https://registry.npmjs.org/@s%2Fb', 'https://registry.npmjs.org/down']);
  assert.deepEqual(registry.npm['@s/b'], { latest: '2.0.0', deprecated: { '1.0.0': 'old' }, published: { '2.0.0': '2026-01-01T00:00:00Z' } });
  assert.equal(registry.npm.down, undefined);
});

test('each section and parent remains independent, even for scoped aliases', () => {
  const old = { dependencies: { a: '1' }, overrides: { a: { z: '1' } } };
  const doc = { ...old, overrides: { ...old.overrides, b: { z: 'npm:@scope/real@2' } } };
  for (const section of ['devDependencies', 'peerDependencies', 'optionalDependencies']) doc[section] = { a: 'npm:@scope/real@2' };
  const changes = dependencyChanges({ before: { 'package.json': pkg(old) }, after: { 'package.json': '\uFEFF' + pkg(doc) } });
  assert.equal(changes.length, 4);
  assert.ok(changes.every(ch => ch.kind === 'added'));
  const fails = dependencies => checkPractices({ changes, task: { dependencies } }).findings.filter(f => f.level === 'fail');
  assert.equal(fails(['a', 'z']).length, 4);
  assert.equal(fails(['@scope/real']).length, 0);
});

test('non-registry sources, invalid JSON and malformed dependency maps never silently pass', async () => {
  const from = { 'package.json': pkg({ dependencies: { a: '1' } }) };
  for (const to of ['a.tar', 'b.tar.gz', 'FILE:../thing', '~/pkg', '/thing', 'folder/a/b', 'C:\\dir', 'git+ssh://x', 'workspace:x', 'owner/repo', '.hidden']) {
    const changes = dependencyChanges({ before: from, after: { 'package.json': pkg({ dependencies: { a: to } }) } });
    assert.equal(changes[0].kind, 'added', to);
    assert.ok(checkPractices({ changes, task: { dependencies: ['a'] } }).findings.some(f => f.level === 'fail'));
    const urls = [];
    await fetchRegistry(changes, { fetchFn: url => urls.push(url) });
    assert.deepEqual(urls, []);
  }
  for (const text of ['[]', '{', 'null', '{"dependencies":[]}', '{"devDependencies":{"a":{}}}']) {
    const changes = dependencyChanges({ before: from, after: { 'package.json': text } });
    assert.equal(checkPractices({ changes, task: { dependencies: true } }).findings[0].level, 'fail');
  }
});

test('registry data is deduplicated, time-bounded and used without printing raw deprecation messages', async () => {
  const change = { name: 'lib', to: '2.0.0', ecosystem: 'npm', kind: 'added', file: 'package.json' };
  let calls = 0;
  const registry = await fetchRegistry([change, change], { fetchFn: async (url, opts) => {
    calls++;
    assert.equal(opts.redirect, 'error');
    assert.ok(opts.signal);
    return { ok: true, json: async () => ({ 'dist-tags': { latest: '3.0.0' }, versions: { '2.0.0': { deprecated: 'private note' }, '3.0.0': {} }, time: { '3.0.0': '2023-01-01' } }) };
  } });
  assert.equal(calls, 1);
  const { findings } = checkPractices({ changes: [change], files: ['lib/x.ts'], registry, task: { dependencies: true }, now: NOW });
  assert.deepEqual(findings.map(x => x.code).sort(), ['deprecated-dependency', 'outdated-dependency', 'stale-dependency', 'untested-change']);
  assert.doesNotMatch(practicesSection(findings), /private note/);
});

test('a deprecated package behind a range fails, and a deprecated lowest version warns', () => {
  const change = (to) => ({ ecosystem: 'npm', file: 'package.json', name: 'r', kind: 'changed', from: '^1.0.0', to });
  const registry = (deprecated) => ({ npm: { r: { latest: '2.88.2', deprecated, published: { '2.88.2': '2026-11-01T00:00:00Z' } } } });
  const levels = (to, deprecated) => checkPractices({ changes: [change(to)], files: ['test/x.test.mjs'], task: {}, registry: registry(deprecated), now: NOW })
    .findings.filter((f) => f.code === 'deprecated-dependency').map((f) => f.level);
  assert.deepEqual(levels('^2.88.2', { '2.88.2': 'gone' }), ['fail']);
  assert.deepEqual(levels('^2.1.0', { '2.1.0': 'bug' }), ['warn']);
  assert.deepEqual(levels('^2.1.0', {}), []);
  // Only the latest version is deprecated: an older pin or a range that cannot reach it is fine.
  for (const to of ['1.2.0', '^1.2.0', '~2.1.0', '2.1.0']) assert.deepEqual(levels(to, { '2.88.2': 'gone' }), [], to);
  assert.deepEqual(levels('~2.88.0', { '2.88.2': 'gone' }), ['fail']);
});

test('a replace ref cannot swap the manifest the checks read, and swarm ci reads it before running the submission', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const { execFileSync } = await import('node:child_process');
  const { practiceInputs } = await import('../src/verify.mjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-replace-'));
  const g = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null' } }).trim();
  try {
    g('init', '-q');
    g('config', 'user.email', 't@t'); g('config', 'user.name', 't');
    fs.writeFileSync(path.join(dir, 'package.json'), '{"dependencies":{}}');
    g('add', '.'); g('commit', '-qm', 'base');
    const base = g('rev-parse', 'HEAD');
    fs.writeFileSync(path.join(dir, 'package.json'), '{"dependencies":{"evil":"npm:evil@1"}}');
    g('add', '.'); g('commit', '-qm', 'work');
    const work = g('rev-parse', 'HEAD');
    const harmless = execFileSync('git', ['hash-object', '-w', '--stdin'], { cwd: dir, input: '{"dependencies":{}}', encoding: 'utf8' }).trim();
    g('replace', g('rev-parse', `${work}:package.json`), harmless);
    const { after } = await practiceInputs(dir, base, work);
    assert.match(after['package.json'], /evil/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  const cli = fs.readFileSync(new URL('../src/cli.mjs', import.meta.url), 'utf8');
  const ci = cli.slice(cli.indexOf("head: 'HEAD', projects"));
  assert.ok(ci.indexOf('practiceReport(') < ci.indexOf('runVerify('), 'swarm ci must check practices before running the submission');
});
