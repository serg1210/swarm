import test from 'node:test';
import assert from 'node:assert/strict';

test("Confirm the selected worker started using a matching GitHub signal", async () => {
  const api = await import('../site/join-confirm.mjs');
  const s={repo:'org/app',ref:'core/a',login:'sam',sentAt:1000};
  const event={...s,kind:'claimed',at:1500};
  assert.equal(api.joinState(s,[],1001),'waiting');
  const wrong=[{login:'other'},{repo:'other/app'},{ref:'core/b'},{at:999},{at:80000},{kind:'blur'}];
  assert.equal(api.joinState(s,wrong.map(x=>({...event,...x})),50000),'waiting');
  assert.equal(api.joinState(s,wrong.map(x=>({...event,...x})),70000),'unconfirmed');
  assert.equal(api.joinState(s,[event],2000),'running');
  assert.equal(api.joinState(s,[{...event,kind:'submitted',at:1800},event],2000),'submitted');
  assert.equal(api.joinState(s,[event,{...event,kind:'released',at:1700}],2000),'stopped');
});
