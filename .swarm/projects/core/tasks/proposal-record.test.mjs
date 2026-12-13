import test from 'node:test';
import assert from 'node:assert/strict';

test("Recognize a saved GitHub proposal without treating a draft as submitted", async () => {
  const api = await import('../../../../site/proposal-record.mjs');
  const parse=api.proposalRecord;
  const i={number:23,title:'[Project] org/app',state:'open',body:'<!-- swarm-project:v1 91 org/app -->\nTest',html_url:'https://github.com/serg1210/swarm/issues/23'};
  const expected={repo:'org/app',id:91,number:23,state:'open',url:i.html_url};
  assert.deepEqual(parse(i),expected);
  assert.deepEqual(parse({...i,state:'closed'}),{...expected,state:'closed'});
  for (const bad of [{number:1},{pull_request:{}},{title:'[Project] org/wrong'},{body:'note '+i.body},{body:i.body+'\n'+i.body},{html_url:'https://example.org/issues/23'}]) assert.equal(parse({...i,...bad}),null);
});
