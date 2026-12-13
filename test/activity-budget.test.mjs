import test from 'node:test';
import assert from 'node:assert/strict';

test("Limit background GitHub requests when visitors share a network", async () => {
  const api = await import('../site/activity-budget.mjs');
  const f=api.canPoll, now=7200000;
  const p={now,requests:Array(11).fill(now-1000),until:0,hidden:false,fresh:false};
  assert.equal(f(p),true);
  for(const v of [{requests:[...p.requests,now]}, {until:now+1},{hidden:true},{fresh:true},{requests:null}]) assert.equal(f({...p,...v}),false);
  assert.equal(f({...p,requests:[...p.requests,now-3600000]}),true);
  // A start in progress may spend up to 24 reads an hour, never more.
  const twelve=[...p.requests,now];
  assert.equal(f({...p,requests:twelve,limit:24}),true);
  assert.equal(f({...p,requests:Array(24).fill(now-1),limit:24}),false);
  for(const limit of [25,0,1.5,'24']) assert.equal(f({...p,limit}),false);
});
