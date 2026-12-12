import test from 'node:test';
import assert from 'node:assert/strict';
import { dependencyChanges, checkPractices, plainVersion, isTestFile, practicesSection, describePractices, dependencyRule } from '../src/practices.mjs';
import { taskDependencies } from '../src/project.mjs';
import { buildPrompt } from '../src/worker.mjs';

test('package.json sections, new files and other manifests', () => {
  const changes = dependencyChanges({
    before: { 'go.mod': 'module x', 'web/package.json': '{}' },
    after: { 'go.mod': 'module x', 'web/package.json': JSON.stringify({ peerDependencies: { '@s/p': '1.0.0' } }), 'package.json': JSON.stringify({ optionalDependencies: { z: '2' } }), 'Cargo.toml': '[package]' },
  });
  assert.deepEqual(changes.map((c) => [c.ecosystem, c.file, c.name, c.kind]), [
    ['cargo', 'Cargo.toml', null, 'touched'],
    ['npm', 'package.json', 'z', 'added'],
    ['npm', 'web/package.json', '@s/p', 'added'],
  ]);
  assert.equal(dependencyChanges({ before: { 'package.json': '{' }, after: { 'package.json': '{}' } })[0].kind, 'touched');
});

test('versions, test files and the task rule', () => {
  assert.equal(plainVersion('^1.2.3'), '1.2.3');
  assert.equal(plainVersion('~2.0.0-beta.1'), '2.0.0-beta.1');
  assert.equal(plainVersion('latest'), null);
  assert.ok(isTestFile('pkg/__tests__/a.js') && !isTestFile('src/testing.mjs') && !isTestFile('src/contest/a.mjs'));
  assert.equal(taskDependencies(true), true);
  assert.deepEqual(taskDependencies(['a', 'b']), ['a', 'b']);
  assert.deepEqual(taskDependencies('a, b'), ['a', 'b']);
  assert.deepEqual(taskDependencies(undefined), []);
  assert.deepEqual(taskDependencies(false), []);
  assert.match(dependencyRule({}), /Do not add dependencies/);
  assert.match(dependencyRule({ dependencies: ['zod'] }), /only these new dependencies: zod/);
  assert.match(dependencyRule({ dependencies: true }), /allows new dependencies/);
});

test('removed dependencies and touched manifests are never failures', () => {
  const r = checkPractices({ changes: [{ ecosystem: 'npm', file: 'package.json', name: 'a', kind: 'removed', from: '1', to: null }, { ecosystem: 'pypi', file: 'requirements.txt', name: null, kind: 'touched', from: null, to: null }], files: ['requirements.txt', 'package.json', 'test/a.test.mjs'], task: {}, registry: {} });
  assert.deepEqual(r.findings.map((f) => [f.level, f.code]), [['info', 'registry-unchecked']]);
});

test('findings for the agent and the pull request', () => {
  const findings = [{ level: 'fail', code: 'unexpected-dependency', message: 'x is new' }, { level: 'warn', code: 'untested-change', message: 'no tests' }];
  assert.match(describePractices(findings), /unexpected-dependency: x is new/);
  assert.doesNotMatch(describePractices(findings), /untested/);
  assert.match(practicesSection(findings), /### Practice checks[\s\S]*warn `untested-change`/);
  assert.match(practicesSection([]), /no findings/);
});

test('the prompt states the dependency rule of the task', () => {
  const project = { verify: [], protect: [] };
  const task = { ref: 'p/t', title: 'T', body: 'Do it', paths: ['src/**'], verify: [], dependencies: ['left-pad'] };
  assert.match(buildPrompt({ project, task }), /only these new dependencies: left-pad/);
  assert.match(buildPrompt({ project, task: { ...task, dependencies: [] } }), /Do not add dependencies/);
});
