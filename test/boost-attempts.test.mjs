import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { BOOST_MIN_USD, nextRunBudget, splitRun } from '../src/boost.mjs';
import { checkBoostBudget } from '../src/cli.mjs';

test('small boosts reduce attempts before splitting the remaining budget', () => {
  const run = (usd, spent = 0, attempts = 2, perRunCap = 3) => {
    const left = nextRunBudget(usd, spent, { perRunCap: attempts * perRunCap });
    return left == null ? null : splitRun(left, attempts, perRunCap);
  };
  assert.deepEqual(run(BOOST_MIN_USD), { attempts: 1, budgetUsd: BOOST_MIN_USD });
  assert.deepEqual(run(0.4), { attempts: 1, budgetUsd: 0.4 });
  assert.deepEqual(run(0.5), { attempts: 2, budgetUsd: 0.25 });
  assert.deepEqual(run(1, 0.42, 8), { attempts: 2, budgetUsd: 0.29 });
  assert.deepEqual(run(9, 8.6, 5, 0.3), { attempts: 1, budgetUsd: 0.3 });
  assert.deepEqual(run(Infinity, 500), { attempts: 2, budgetUsd: 3 });
  assert.equal(run(5, 4.7501), null);
  assert.throws(() => checkBoostBudget(BOOST_MIN_USD - 0.01), /--budget-usd/);
  assert.equal(checkBoostBudget(BOOST_MIN_USD), BOOST_MIN_USD);
});

test('every whole-cent amount gives its exact cents, and a split never spends more than is left', () => {
  for (let cents = 25; cents <= 50000; cents++) {
    const left = nextRunBudget(cents / 100, 0, { perRunCap: 1000 });
    assert.equal(Math.round(left * 100), cents, `${cents / 100}`);
    assert.equal(splitRun(left, 1, 1000).budgetUsd, left, `${cents / 100}`);
    const two = splitRun(left, 2, 1000);
    assert.ok(two.budgetUsd * two.attempts <= left + 1e-9 && Math.round(two.budgetUsd * 100) === Math.floor(cents / two.attempts), `${cents / 100} in ${two.attempts}`);
  }
});

test('the connector advertises the smallest usable boost', () => {
  const cli = fileURLToPath(new URL('../bin/swarm.mjs', import.meta.url));
  const res = spawnSync(process.execPath, [cli, 'mcp'], {
    input: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) + '\n', encoding: 'utf8', timeout: 20000,
  });
  assert.equal(res.status, 0, res.stderr);
  const donate = JSON.parse(res.stdout).result.tools.find((tool) => tool.name === 'swarm_donate');
  assert.equal(donate.inputSchema.properties.boost_usd.minimum, BOOST_MIN_USD);
});
