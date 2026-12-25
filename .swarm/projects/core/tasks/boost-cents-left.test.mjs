import test from 'node:test';
import assert from 'node:assert/strict';
import { nextRunBudget } from '../../../../src/boost.mjs';

/** What `swarm boost` keeps: a running sum of the cost of each run. */
const spentAfter = (runs, costUsd) => {
  let spent = 0;
  for (let i = 0; i < runs; i++) spent += costUsd;
  return spent;
};

test('a running sum of whole-cent costs leaves the exact cents', () => {
  assert.equal(nextRunBudget(10, spentAfter(6, 1.62)), 0.28);
  assert.equal(nextRunBudget(20, spentAfter(9, 1.87), { perRunCap: 6 }), 3.17);
  for (const totalUsd of [5, 10, 25, 100, 500]) {
    for (const cents of [5, 13, 55, 95, 162, 324, 599]) {
      let spent = 0;
      for (let run = 1; run <= 900; run++) {
        const left = totalUsd * 100 - run * cents;
        if (left < 25) break;
        spent += cents / 100;
        assert.equal(nextRunBudget(totalUsd, spent, { perRunCap: 1000 }), left / 100, `$${totalUsd} after runs of ${cents} cents, ${left} cents left`);
      }
    }
  }
});

test('a last run of exactly the minimum still starts', () => {
  assert.equal(nextRunBudget(25, spentAfter(45, 0.55)), 0.25);
  assert.equal(nextRunBudget(100, spentAfter(105, 0.95)), 0.25);
});

test('real fractions of a cent still round down, and the limits stay', () => {
  assert.equal(nextRunBudget(5, 4.7501), null);
  assert.equal(nextRunBudget(500, 499.7501), null);
  assert.equal(nextRunBudget(1, 0.123), 0.87);
  assert.equal(nextRunBudget(5, 4.76), null);
  assert.equal(nextRunBudget(5, 5), null);
  assert.equal(nextRunBudget(5, 6), null);
  assert.equal(nextRunBudget(5, 0), 3);
  assert.equal(nextRunBudget(Infinity, 999.99, { perRunCap: 6 }), 6);
});
