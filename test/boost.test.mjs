import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { BOOST_MAX_USD, nextRunBudget, boostTargets, parseBoostUsd, parseBoostAmount } from '../src/boost.mjs';
import { parseArgs } from '../src/cli.mjs';
import { donateArgs } from '../src/mcp.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('budget per run', () => {
  assert.equal(BOOST_MAX_USD, 500);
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
  assert.equal(parseBoostUsd('120'), 120);
  assert.equal(parseBoostUsd('500'), 500);
  for (const bad of [undefined, '', 'five', '0', '-3', 'NaN', true]) assert.throws(() => parseBoostUsd(bad), (e) => e instanceof RangeError && e.message.includes('--usd'), String(bad));
  assert.throws(() => parseBoostUsd('500.01'), (e) => e instanceof RangeError && e.message.includes('500') && e.message.includes('--unlimited'));
});

test('an amount or no limit, exactly one', () => {
  assert.deepEqual(parseBoostAmount({ usd: '20' }), { unlimited: false, totalUsd: 20 });
  assert.deepEqual(parseBoostAmount({ usd: '20', unlimited: false }), { unlimited: false, totalUsd: 20 });
  assert.deepEqual(parseBoostAmount({ unlimited: true }), { unlimited: true, totalUsd: Infinity });
  assert.deepEqual(parseBoostAmount({ unlimited: 'true' }), { unlimited: true, totalUsd: Infinity });
  for (const bad of [{}, { usd: '5', unlimited: true }]) {
    assert.throws(() => parseBoostAmount(bad), (e) => e instanceof RangeError && e.message.includes('--usd') && e.message.includes('--unlimited'), JSON.stringify(bad));
  }
  assert.throws(() => parseBoostAmount({ usd: '0' }), RangeError);
  assert.equal(nextRunBudget(Infinity, 0, { perRunCap: 3 }), 3);
  assert.equal(nextRunBudget(Infinity, 999.99, { perRunCap: 6 }), 6);
});

test('swarm boost refuses a bad amount before touching anything', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-boost-'));
  for (const [args, msg] of [[['boost'], /--usd/], [['boost', '--usd', '0'], /--usd/], [['boost', '--usd', '750'], /500/], [['boost', '--usd', '5', '--unlimited'], /--unlimited/]]) {
    const res = spawnSync(process.execPath, [path.join(root, 'bin', 'swarm.mjs'), ...args], { encoding: 'utf8', env: { ...process.env, SWARM_HOME: home, SWARM_REPO: '/nonexistent/repo' }, timeout: 20000 });
    assert.notEqual(res.status, 0, args.join(' '));
    assert.match(res.stdout + res.stderr, msg, args.join(' '));
  }
  assert.deepEqual(fs.readdirSync(home), [], 'nothing was written');
});

test('only explicit CLI opt-ins enable unlimited boosts', () => {
  for (const flag of ['--unlimited', '--unlimited=true']) {
    const args = parseArgs(['boost', flag, '--project', 'core']);
    assert.equal(parseBoostAmount(args).unlimited, true);
    assert.equal(args.project, 'core');
  }
  const regular = parseArgs(['run', '--budget-usd=1', '--budget-usd=2', '--attempts=1', '--attempts=2']);
  assert.deepEqual([regular['budget-usd'], regular.attempts], ['2', '2']);
});

test('ambiguous boosts and invalid caps stop before configuration or identity setup', (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-bad-boost-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  // Reaching configuration would produce a different error and fail these assertions.
  fs.writeFileSync(path.join(home, 'config.json'), '{');
  const cases = [
    ...['false', '0', '', 'treu'].map((value) => [[`--unlimited=${value}`], /--unlimited/]),
    [['--unlimited', 'false'], /--unlimited/],
    [['--usd=5', 'extra'], /--usd/],
    [['--unlimited', '--unlimited=true'], /--unlimited/],
    [['--usd', '5', '--usd=50'], /--usd/],
    [['--unlimited', '--budget-usd=1', '--budget-usd', '3'], /--budget-usd/],
    [['--attempts=1', '--usd=5', '--attempts=3'], /--attempts/],
    [['--unlimited', '--budget-usd', '0'], /--budget-usd/],
    [['--usd=20', '--budget-usd=bad'], /--budget-usd/],
    ...['0', '-1', '0.5', '2.5', 'NaN', 'Infinity'].map((n) => [['--usd=5', '--attempts', n], /--attempts/]),
  ];
  for (const [flags, error] of cases) {
    const result = spawnSync(process.execPath, [path.join(root, 'bin/swarm.mjs'), 'boost', ...flags], {
      env: { ...process.env, SWARM_HOME: home }, encoding: 'utf8', timeout: 20000,
    });
    assert.equal(result.status, 1, flags.join(' '));
    assert.match(result.stderr, error, flags.join(' '));
  }
  assert.deepEqual(fs.readdirSync(home), ['config.json']);
});

test('connector preserves the per-run cap and distinguishes ordinary donations from boosts', () => {
  const regular = parseArgs(donateArgs({ boost_unlimited: false, max_tasks: 2 }));
  assert.deepEqual(regular._, ['run']);
  assert.equal(regular['max-tasks'], '2');
  for (const amount of [{ boost_usd: 5, boost_unlimited: false }, { boost_unlimited: true }]) {
    const args = parseArgs(donateArgs({ ...amount, project: 'core', budget_usd: 0.75 }));
    assert.deepEqual(args._, ['boost']);
    assert.equal(args.project, 'core');
    assert.equal(args['budget-usd'], '0.75');
    assert.equal(parseBoostAmount(args).totalUsd, amount.boost_usd ?? Infinity);
    for (const budget_usd of [0, 0.24, -1, NaN, Infinity, null, '2']) {
      assert.throws(() => donateArgs({ ...amount, budget_usd }), RangeError);
    }
  }
});

test('malformed MCP boost choices cannot fall through to a regular job', (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-bad-donate-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const invalid = [
    { boost_unlimited: 'false' }, { boost_unlimited: 'true' }, { boost_unlimited: 1 },
    { boost_usd: '5' }, { boost_usd: 501 }, { boost_usd: 5, boost_unlimited: true },
    { boost_unlimited: true, budget_usd: 0 },
  ];
  const input = invalid.map((args, id) => JSON.stringify({
    jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'swarm_donate', arguments: { ...args, intent:'donate' } },
  })).join('\n') + '\n';
  const result = spawnSync(process.execPath, [path.join(root, 'bin/swarm.mjs'), 'mcp'], {
    env: { ...process.env, SWARM_HOME: home, SWARM_HANDLE: 'test', SWARM_IDENTITY: '', PATH: '/nonexistent' },
    input, encoding: 'utf8', timeout: 20000,
  });
  assert.equal(result.status, 0, result.stderr);
  const replies = result.stdout.trim().split('\n').map(JSON.parse);
  assert.equal(replies.length, invalid.length);
  for (const { result } of replies) {
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /boost_|--unlimited|--budget-usd/);
  }
  assert.deepEqual(fs.readdirSync(home), []);
});
