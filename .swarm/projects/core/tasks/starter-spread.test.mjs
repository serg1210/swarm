import test from 'node:test';
import assert from 'node:assert/strict';

test("Distribute starter suggestions across participating projects", async () => {
  const api = await import('../../../../src/starter-spread.mjs');
  const a={repo:'org/app',ref:'core/a'}, b={...a,ref:'core/b'}, c={...a,repo:'x/lib'}, d={...a,ref:'docs/d'};
  const rows=Object.freeze([a,b,a,c,d]);
  assert.deepEqual(api.spreadStarters(rows,5),[a,c,d,b]);
  assert.deepEqual(api.spreadStarters(rows,2),[a,c]);
  for (const n of [0,-1,1.5]) assert.deepEqual(api.spreadStarters(rows,n),[]);
});
