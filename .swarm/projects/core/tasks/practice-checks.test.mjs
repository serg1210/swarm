import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { dependencyChanges, checkPractices } from '../../../../src/practices.mjs';

const root = new URL('../../../../', import.meta.url);
const pkg = (deps, dev = {}) => JSON.stringify({ name: 'x', dependencies: deps, devDependencies: dev });
const NOW = '2026-12-12T00:00:00Z';

test('dependency changes from package.json', () => {
  const changes = dependencyChanges({
    before: { 'package.json': pkg({ a: '^1.0.0', b: '^2.0.0' }, { t: '1.0.0' }), 'requirements.txt': 'x==1' },
    after: { 'package.json': pkg({ a: '^1.2.0', c: '^3.0.0' }, { t: '1.0.0' }), 'requirements.txt': 'x==2' },
  });
  const npm = changes.filter((c) => c.ecosystem === 'npm');
  assert.deepEqual(npm.map((c) => [c.name, c.kind, c.from ?? null, c.to ?? null]), [
    ['a', 'changed', '^1.0.0', '^1.2.0'],
    ['b', 'removed', '^2.0.0', null],
    ['c', 'added', null, '^3.0.0'],
  ]);
  assert.ok(changes.some((c) => c.file === 'requirements.txt' && c.kind === 'touched'));
  assert.deepEqual(dependencyChanges({ before: { 'package.json': pkg({ a: '1' }) }, after: { 'package.json': pkg({ a: '1' }) } }), []);
});

const registry = {
  npm: {
    left: { latest: '5.1.0', deprecated: { '3.0.0': 'Use something else' }, published: { '5.1.0': '2026-10-01T00:00:00Z' } },
    old: { latest: '1.0.0', deprecated: {}, published: { '1.0.0': '2021-01-01T00:00:00Z' } },
    ok: { latest: '2.0.0', deprecated: {}, published: { '2.0.0': '2026-11-01T00:00:00Z' } },
  },
};
const codes = (r, level) => r.findings.filter((f) => !level || f.level === level).map((f) => f.code).sort();
const add = (name, to) => ({ ecosystem: 'npm', file: 'package.json', name, kind: 'added', from: null, to });

test('a dependency the task does not allow fails', () => {
  const r = checkPractices({ changes: [add('ok', '^2.0.0')], files: ['src/a.mjs', 'test/a.test.mjs'], task: {}, registry, now: NOW });
  assert.deepEqual(codes(r, 'fail'), ['unexpected-dependency']);
  const allowed = checkPractices({ changes: [add('ok', '^2.0.0')], files: ['src/a.mjs', 'test/a.test.mjs'], task: { dependencies: ['ok'] }, registry, now: NOW });
  assert.deepEqual(codes(allowed, 'fail'), []);
  const any = checkPractices({ changes: [add('ok', '^2.0.0')], files: ['src/a.mjs', 'test/a.test.mjs'], task: { dependencies: true }, registry, now: NOW });
  assert.deepEqual(codes(any), []);
});

test('deprecated, outdated and stale packages are flagged', () => {
  const r = checkPractices({ changes: [add('left', '3.0.0'), add('old', '1.0.0')], files: ['src/a.mjs', 'test/a.test.mjs'], task: { dependencies: true }, registry, now: NOW });
  assert.deepEqual(codes(r, 'fail'), ['deprecated-dependency']);
  assert.deepEqual(codes(r, 'warn'), ['outdated-dependency', 'stale-dependency']);
  for (const f of r.findings) assert.ok(typeof f.message === 'string' && f.message.length > 0);
});

test('unknown packages are noted, not failed', () => {
  const r = checkPractices({ changes: [add('mystery', '1.0.0')], files: ['src/a.mjs', 'test/a.test.mjs'], task: { dependencies: true }, registry, now: NOW });
  assert.deepEqual(codes(r), ['registry-unchecked']);
});

test('code without tests is a warning', () => {
  assert.deepEqual(codes(checkPractices({ changes: [], files: ['src/a.mjs'], task: {}, registry, now: NOW })), ['untested-change']);
  for (const t of ['test/a.test.mjs', 'tests/x.py', 'src/__tests__/a.js', 'src/a.spec.ts', 'lib/b.test.js']) {
    assert.deepEqual(codes(checkPractices({ changes: [], files: ['src/a.mjs', t], task: {}, registry, now: NOW })), [], t);
  }
  assert.deepEqual(codes(checkPractices({ changes: [], files: ['docs/a.md'], task: {}, registry, now: NOW })).filter((c) => c === 'untested-change'), []);
});

test('the checks are wired in', () => {
  const cli = fs.readFileSync(new URL('src/cli.mjs', root), 'utf8');
  assert.match(cli, /practices/);
  const worker = fs.readFileSync(new URL('src/worker.mjs', root), 'utf8');
  assert.match(worker, /practices\.mjs/);
});

test('swapping what an existing dependency points to counts as adding one', () => {
  for (const to of ['npm:evil@1.0.0', 'git+https://example.com/x.git', 'file:../x', 'link:../x', 'https://example.com/x.tgz']) {
    const changes = dependencyChanges({ before: { 'package.json': pkg({ a: '^1.0.0' }) }, after: { 'package.json': pkg({ a: to }) } });
    assert.ok(changes.some((c) => c.kind === 'added'), `${to}: ${JSON.stringify(changes)}`);
    const r = checkPractices({ changes, files: ['src/a.mjs', 'test/a.test.mjs'], task: {}, registry, now: NOW });
    assert.ok(codes(r, 'fail').includes('unexpected-dependency'), to);
  }
});

test('overrides and resolutions are dependency changes', () => {
  const before = { 'package.json': JSON.stringify({ name: 'p', dependencies: {} }) };
  for (const extra of [{ overrides: { x: '1.0.0' } }, { overrides: { y: { x: '1.0.0' } } }, { resolutions: { x: '1.0.0' } }]) {
    const after = { 'package.json': JSON.stringify({ name: 'p', dependencies: {}, ...extra }) };
    assert.ok(dependencyChanges({ before, after }).length > 0, JSON.stringify(extra));
  }
});

test('the task comes from the signed receipt, and a failed check is reported', () => {
  const cli = fs.readFileSync(new URL('src/cli.mjs', root), 'utf8');
  assert.ok(!/Swarm-Task/.test(cli), 'the practices command must not read the task from a commit message');
  const worker = fs.readFileSync(new URL('src/worker.mjs', root), 'utf8');
  assert.match(worker, /report\('failed'/);
});

test('a section that overrides another is compared on its own', () => {
  const before = { 'package.json': pkg({ a: '^1.0.0' }) };
  const after = { 'package.json': pkg({ a: '^1.0.0' }, { a: 'npm:evil@1.0.0' }) };
  const changes = dependencyChanges({ before, after });
  assert.ok(changes.some((c) => c.kind === 'added'), JSON.stringify(changes));
  const r = checkPractices({ changes, files: ['src/a.mjs', 'test/a.test.mjs'], task: {}, registry, now: NOW });
  assert.ok(codes(r, 'fail').includes('unexpected-dependency'));
});

test('every local path npm accepts counts as adding a dependency', () => {
  for (const to of ['evil.tgz', 'x.tar.gz', '.evil', '../evil', 'C:\\evil', 'dir\\evil', 'workspace:*']) {
    const changes = dependencyChanges({ before: { 'package.json': pkg({ a: '^1.0.0' }) }, after: { 'package.json': pkg({ a: to }) } });
    assert.ok(changes.some((c) => c.kind === 'added'), `${to}: ${JSON.stringify(changes)}`);
  }
});

test('a byte-order mark does not hide a manifest, and an unparseable one fails', () => {
  const before = { 'package.json': pkg({ a: '^1.0.0' }) };
  const changes = dependencyChanges({ before, after: { 'package.json': '\uFEFF' + pkg({ a: '^1.0.0', b: '^1.0.0' }) } });
  assert.deepEqual(changes.filter((c) => c.ecosystem === 'npm').map((c) => [c.name, c.kind]), [['b', 'added']]);
  const broken = dependencyChanges({ before, after: { 'package.json': '{ "dependencies": ' } });
  const r = checkPractices({ changes: broken, files: ['package.json'], task: {}, registry, now: NOW });
  assert.ok(codes(r, 'fail').length > 0, JSON.stringify(r.findings));
});
