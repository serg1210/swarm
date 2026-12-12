import test from 'node:test';
import assert from 'node:assert/strict';

test("Keep the newest valid activity when GitHub or Pages is delayed", async () => {
  const api = await import('../../../../site/activity-source.mjs');
  const a={at:100,source:'pages',rows:[]}, b={at:80,source:'github',rows:[1]};
  const read=api.activitySource;
  assert.deepEqual(read([a,b,{...a,at:201},{...b,at:180,rows:null}],200,100),{sample:a,state:'stale'});
  assert.deepEqual(read([b,a],199,100),{sample:a,state:'fresh'});
  assert.deepEqual(read([{...a,source:'github'},a],110,100),{sample:a,state:'fresh'});
  assert.deepEqual(read([],100,20),{sample:null,state:'unknown'});
});
