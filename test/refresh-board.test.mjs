import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test("Keep live activity usable when several visitors share one IP address", async () => {
  const api = await import('../site/refresh-board.mjs');
  assert.ok(read('site/index.html').includes('./refresh-board.mjs'));
  const p={now:100000,requests:[],until:0,hidden:false};
  const sample={at:99999,source:'pages',rows:[]};
  assert.deepEqual(api.nextRead([sample],p,30000),{state:'fresh',poll:false});
  assert.deepEqual(api.nextRead([{...sample,at:1}],p,30000),{state:'stale',poll:true});
  assert.deepEqual(api.nextRead([],{...p,until:100001},30000),{state:'unknown',poll:false});
  assert.equal(api.nextRead([],{...p,requests:Array(12).fill(99999)},30000).poll,false);
});

test('retry a failed sample after the throttle expires without waiting for its normal lifetime', async () => {
  const { nextRead } = await import('../site/refresh-board.mjs');
  const policy = { now: 200000, hidden: false, requests: [], until: 200000 };
  const failed = [{ at: 199000, source: 'github', rows: [], failed: true }];
  assert.deepEqual(nextRead(failed, policy, 120000), { state: 'stale', poll: true });
  assert.equal(nextRead(failed, { ...policy, now: policy.now - 1 }, 120000).poll, false);
});
