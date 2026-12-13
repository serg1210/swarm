import test from 'node:test';
import assert from 'node:assert/strict';
import { checkPractices } from '../src/practices.mjs';

function findings(to, latest, deprecated = latest) {
  const changes = [{ ecosystem: 'npm', name: 'lib', kind: 'changed', to, file: 'package.json' }];
  const registry = { npm: { lib: { latest, deprecated: { [deprecated]: 'obsolete' } } } };
  return checkPractices({ changes, registry }).findings.map(f => [f.level, f.code]);
}
const failure = [['fail', 'deprecated-dependency']];

test('caret ranges exclude incompatible pre-1.0 versions and versions below the floor', () => {
  assert.deepEqual(findings('^0.2.3', '0.9.0'), []);
  assert.deepEqual(findings('^0.0.3', '0.0.4'), []);
  assert.deepEqual(findings('^1.5.0', '1.2.0'), []);
  assert.deepEqual(findings('^0.2.3', '0.2.9'), failure);
});

test('comparators, unions and aliases use the actual range', () => {
  assert.deepEqual(findings('>=2.0.0 <4.0.0', '3.1.0'), failure);
  assert.deepEqual(findings('npm:lib@^1 || 3.x', '3.1.0'), failure);
  assert.deepEqual(findings('^1 || ^4', '3.1.0'), []);
  assert.deepEqual(findings('>=1 <3', '3.1.0'), [['warn', 'outdated-dependency']]);
  assert.deepEqual(findings('^1.5.0', '1.6.0-rc.2'), []);
  assert.deepEqual(findings('^1.6.0-rc.1', '1.6.0-rc.2'), failure);
});

test('a union admitting the current major prerelease does not target only an older major', () => {
  assert.deepEqual(findings('<2 || 3.0.0-rc.2', '3.0.0-rc.2'), failure);
  assert.deepEqual(findings('<2 || 3.0.0-rc.2', '3.1.0'), []);
  assert.deepEqual(findings('<3', '3.1.0'), [['warn', 'outdated-dependency']]);
});

test('deprecated pins fail, computed minimums warn, and other tags remain unchecked', () => {
  for (const spec of ['latest', 'v2.0.0', '= 2.0.0']) assert.deepEqual(findings(spec, '2.0.0'), failure);
  assert.deepEqual(findings('>2.0.0 <3', '2.9.0', '2.0.1'), [['warn', 'deprecated-dependency']]);
  assert.deepEqual(findings('>2.0.0 <3', '2.9.0', '2.0.0'), []);
  for (const spec of ['canary', '1..0', '<0.0.0-0', '1'.repeat(4097)]) {
    assert.deepEqual(findings(spec, '2.0.0'), [['info', 'registry-unchecked']]);
  }
});
