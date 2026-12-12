import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { BOOST_MAX_USD, nextRunBudget, boostTargets, parseBoostUsd } from '../src/boost.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('budget per run', () => {
  assert.equal(BOOST_MAX_USD, 50);
  assert.equal(nextRunBudget(5, 0), 3);
  assert.equal(nextRunBudget(5, 3.4), 1.6);
  assert.equal(nextRunBudget(5, 4.999), null);
  assert.equal(nextRunBudget(5, 4.75), 0.25);
  assert.equal(nextRunBudget(5, 4.751), null);
  assert.equal(nextRunBudget(2.5, 0, { perRunCap: 1 }), 1);
  assert.equal(nextRunBudget(1, 0.123), 0.87);
  assert.equal(nextRunBudget(1, 0.9, { minRunUsd: 0.05 }), 0.1);
  assert.equal(nextRunBudget(5, 6), null);
});

test('targets by task and by feature', () => {
  const r = (ref, feature) => ({ task: { ref, id: ref.split('/')[1], feature }, state: 'open' });
  const rows = [r('g/grip', 'Car physics'), r('g/drift', 'car PHYSICS '), r('g/roads', '4K roads'), r('g/menu', null)];
  const copy = JSON.parse(JSON.stringify(rows));
  assert.deepEqual(boostTargets(rows).map((x) => x.task.ref), ['g/grip', 'g/drift', 'g/roads', 'g/menu']);
  assert.deepEqual(boostTargets(rows, { feature: '  car physics' }).map((x) => x.task.ref), ['g/grip', 'g/drift']);
  assert.deepEqual(boostTargets(rows, { task: 'g/roads' }).map((x) => x.task.ref), ['g/roads']);
  assert.deepEqual(boostTargets(rows, { task: 'menu' }).map((x) => x.task.ref), ['g/menu']);
  assert.deepEqual(boostTargets(rows, { feature: 'Sound' }), []);
  assert.deepEqual(rows, copy);
});

test('the amount is checked', () => {
  assert.equal(parseBoostUsd('5'), 5);
  assert.equal(parseBoostUsd(12.5), 12.5);
  assert.equal(parseBoostUsd('50'), 50);
  for (const bad of [undefined, '', 'five', '0', '-3', 'NaN', true]) assert.throws(() => parseBoostUsd(bad), (e) => e instanceof RangeError && e.message.includes('--usd'), String(bad));
  assert.throws(() => parseBoostUsd('50.01'), (e) => e instanceof RangeError && e.message.includes('50'));
});

test('swarm boost refuses a bad amount before touching anything', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-boost-'));
  for (const args of [['boost'], ['boost', '--usd', '0'], ['boost', '--usd', '75']]) {
    const res = spawnSync(process.execPath, [path.join(root, 'bin', 'swarm.mjs'), ...args], { encoding: 'utf8', env: { ...process.env, SWARM_HOME: home, SWARM_REPO: '/nonexistent/repo' }, timeout: 20000 });
    assert.notEqual(res.status, 0, args.join(' '));
    assert.match(res.stdout + res.stderr, args.length === 3 && args[2] === '75' ? /50/ : /--usd/);
  }
  assert.deepEqual(fs.readdirSync(home), [], 'nothing was written');
});
