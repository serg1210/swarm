import test from 'node:test';
import assert from 'node:assert/strict';

test("Check the repository exists and can accept public contributions", async () => {
  const api = await import('../../../../site/proposal-eligibility.mjs');
  const check = api.eligibility;
  const data = {id:12, full_name:'Org/App', private:false, archived:false, disabled:false};
  assert.equal(check('org/app',{status:200,data}), 'eligible');
  for (const [patch, expected] of [[{private:true},'unavailable'],[{archived:true},'archived'],[{disabled:true},'unavailable'],[{full_name:'org/other'},'moved'],[{id:0},'unavailable']]) {
    assert.equal(check('org/app',{status:200,data:{...data,...patch}}),expected);
  }
  assert.equal(check('org/app',{status:404}), 'unavailable');
  for (const status of [403,429,503]) assert.equal(check('org/app',{status}), 'retry');
  assert.equal(check('org/app',null),'retry');
});
