import test from 'node:test';
import assert from 'node:assert/strict';

test("Isolate claims, pull requests and receipts by repository", async () => {
  const api = await import('../../../../site/target-activity.mjs');
  const a={repo:'ACME/Lib',ref:'core/fix',n:1}, b={...a,repo:'other/lib'}, old={ref:a.ref,n:1};
  const rows=Object.freeze([a,b,old,null,{...a,ref:'core2/fix'},{...a,ref:'core/a/b'}]);
  assert.deepEqual(api.activityFor({repo:'acme/lib',project:'core'},rows),[a]);
  assert.deepEqual(api.activityFor({repo:'serg1210/swarm',project:'core'},rows),[old]);
});
