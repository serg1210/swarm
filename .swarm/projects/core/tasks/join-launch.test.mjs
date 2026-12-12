import test from 'node:test';
import assert from 'node:assert/strict';

test("Start a single contribution attempt from a deliberate click", async () => {
  const api = await import('../../../../site/join-launch.mjs');
  const sent=[], opts={repo:'org/app',ref:'core/a',runner:'codex',authorized:true};
  const launch=api.makeLauncher(async x=>{sent.push(x);return true});
  assert.equal((await launch({...opts,authorized:false})).state,'setup');
  assert.equal(sent.length,0);
  const res=await Promise.all([launch(opts),launch(opts)]);
  assert.deepEqual(sent,[{repo:opts.repo,ref:opts.ref,runner:opts.runner}]);
  assert.ok(res.every(x=>x.state==='sent'));
  let count=0;
  const retry=api.makeLauncher(async()=>{if(++count===1) throw Error('blocked'); return true});
  assert.equal((await retry(opts)).state,'fallback');
  assert.equal((await retry(opts)).state,'sent');
  assert.equal((await api.makeLauncher(async()=>false)(opts)).state,'fallback');
});
