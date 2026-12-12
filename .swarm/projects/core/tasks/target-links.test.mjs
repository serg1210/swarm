import test from 'node:test';
import assert from 'node:assert/strict';

test("Resolve a shared task link against approved projects", async () => {
  const api = await import('../../../../site/target-links.mjs');
  const list=[{repo:'serg1210/swarm',project:'core'},{repo:'org/app',project:'core'}];
  const q='?task=core/fix&projectKey=org%2Fapp%23core';
  assert.deepEqual(api.resolveTarget(q,list),{repo:'org/app',ref:'core/fix'});
  assert.deepEqual(api.resolveTarget('?task=core/fix&repo=evil/x',list),{repo:'serg1210/swarm',ref:'core/fix'});
  for (const s of [q+'&task=core/fix',q+'&projectKey=org%2Fapp%23core',q.replace('org','other'),q.replace('core/fix','gtm/fix'),'?task=core/..']) assert.equal(api.resolveTarget(s,list),null);
});
