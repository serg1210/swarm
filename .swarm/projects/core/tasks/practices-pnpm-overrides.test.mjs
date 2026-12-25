import test from 'node:test';
import assert from 'node:assert/strict';
import { checkPractices, dependencyChanges, isManifest } from '../../../../src/practices.mjs';

const base = { dependencies: { lodash: '^4.17.21' } };
const url = 'https://pkg.example/lodash.tgz';
const diff = (extra, before = {}) => dependencyChanges({
  before: { 'package.json': JSON.stringify({ ...base, ...before }) },
  after: { 'package.json': JSON.stringify({ ...base, ...extra }) },
});
const codes = (changes, task) => checkPractices({ changes, files: ['package.json', 'test/a.test.js'], task }).findings
  .filter((f) => f.level === 'fail').map((f) => f.code);

test('a pnpm override that redirects a package is an unapproved dependency', () => {
  const changes = diff({ pnpm: { overrides: { lodash: url } } });
  assert.deepEqual(changes.map((c) => [c.file, c.name, c.kind, c.from, c.to]), [['package.json', 'lodash', 'added', null, url]]);
  assert.deepEqual(codes(changes), ['unexpected-dependency']);
});

test('changing an existing pnpm override to another source is reported too', () => {
  const changes = diff({ pnpm: { overrides: { lodash: url } } }, { pnpm: { overrides: { lodash: '4.17.21' } } });
  assert.deepEqual(changes.map((c) => [c.name, c.from, c.to]), [['lodash', '4.17.21', url]]);
  assert.deepEqual(codes(changes), ['unexpected-dependency']);
});

test('pnpm selectors name the package that is replaced', () => {
  for (const [key, name] of [
    ['lodash@^4.17.0', 'lodash'], ['lodash@>=4 <5', 'lodash'], ['express@4>lodash', 'lodash'], ['express>lodash@4', 'lodash'],
    ['@acme/lib', '@acme/lib'], ['@acme/lib@2', '@acme/lib'], ['@acme/app>@acme/lib', '@acme/lib'], ['@acme/app@1>@acme/lib@2', '@acme/lib'],
  ]) {
    assert.deepEqual(diff({ pnpm: { overrides: { [key]: '4.17.21' } } }).map((c) => c.name), [name], key);
  }
});

test('a pnpm override map that is not an object of strings is invalid', () => {
  for (const overrides of [['lodash'], { lodash: 4 }, 'lodash']) {
    assert.deepEqual(diff({ pnpm: { overrides } }).map((c) => c.kind), ['invalid'], JSON.stringify(overrides));
  }
});

test('an approved package may be overridden from the registry', () => {
  assert.deepEqual(codes(diff({ pnpm: { overrides: { lodash: '4.17.21' } } }), { dependencies: ['lodash'] }), []);
});

test('a change to pnpm-workspace.yaml asks for a review', () => {
  assert.equal(isManifest('pnpm-workspace.yaml'), true);
  assert.equal(isManifest('docs/pnpm-workspace.yaml.md'), false);
  const changes = dependencyChanges({ before: {}, after: { 'pnpm-workspace.yaml': 'overrides:\n  lodash: ' + url + '\n' } });
  assert.deepEqual(changes.map((c) => [c.file, c.ecosystem, c.kind]), [['pnpm-workspace.yaml', 'pnpm', 'touched']]);
  const { findings } = checkPractices({ changes, files: ['pnpm-workspace.yaml'] });
  assert.ok(findings.some((f) => f.level === 'info' && f.message.includes('pnpm-workspace.yaml')));
  assert.ok(!findings.some((f) => f.level === 'fail'));
});

test('other pnpm settings, unchanged overrides and the other sections behave as before', () => {
  const pnpm = { overrides: { lodash: '4.17.21' } };
  assert.deepEqual(diff({ pnpm }, { pnpm }), []);
  assert.deepEqual(diff({ pnpm: { onlyBuiltDependencies: ['esbuild'] } }), []);
  for (const section of ['overrides', 'resolutions', 'devDependencies']) {
    assert.deepEqual(diff({ [section]: { lodash: url } }).map((c) => [c.name, c.via, c.kind]), [['lodash', section, 'added']], section);
  }
  assert.deepEqual(diff({ overrides: { express: { lodash: url } } }).map((c) => c.name), ['lodash']);
  assert.deepEqual(diff({ resolutions: { 'express/lodash': url } }).map((c) => c.name), ['lodash']);
});
