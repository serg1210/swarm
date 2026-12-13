import test from 'node:test';
import assert from 'node:assert/strict';

test("Resolve repeat submissions to the existing proposal", async () => {
  const api = await import('../../../../site/proposal-history.mjs');
  const lookup=api.proposalHistory;
  const key={id:44,repo:'team/app'}, row=(number,state='open')=>({...key,number,state,url:'https://github.com/serg1210/swarm/issues/'+number});
  const rows=Object.freeze([row(9),row(7),row(7),row(12,'closed'),{...row(1),id:55}]);
  assert.deepEqual(lookup(key,rows,true),{state:'pending',record:row(7)});
  assert.deepEqual(lookup(key,[row(2,'closed'),row(5,'closed')],true),{state:'closed',record:row(5,'closed')});
  assert.deepEqual(lookup(key, [{...row(3),repo:'team/b'}],false),{state:'unknown',record:null});
  assert.deepEqual(lookup(key, [],true),{state:'missing',record:null});
});
