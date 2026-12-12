import test from 'node:test';
import assert from 'node:assert/strict';

test("Measure the shortage of claimable starter tasks across repositories", async () => {
  const api = await import('../../../../src/starter-count.mjs');
  const t={repo:'demo/lib',ref:'core/a',state:'open',size:'S',claimable:true};
  const rows=[t,{...t,repo:'Demo/Lib'},{...t,repo:'other/lib'},{...t,ref:'core/b',state:'claimed'},{...t,ref:'core/c',claimable:false},{...t,ref:'core/d',size:'M'},null];
  assert.deepEqual(api.starterCount(rows),{count:2,shortage:18,repositories:2});
  assert.deepEqual(api.starterCount(rows,1),{count:2,shortage:0,repositories:2});
});
