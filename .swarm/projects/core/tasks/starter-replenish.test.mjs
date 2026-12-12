import test from 'node:test';
import assert from 'node:assert/strict';

test("Find real unassigned issues when a project runs low on starter work", async () => {
  const api = await import('../../../../src/starter-replenish.mjs');
  const row={number:1,title:'Improve help',state:'open',locked:false,assignees:[],labels:[{name:'Good First Issue'}]};
  const rows=[row,row,{...row,number:2,pull_request:{}},{...row,number:3,assignees:[{}]},{...row,number:4,title:'[swarm] core/a'},{...row,number:5},{...row,number:6,locked:true},{...row,number:7,labels:[{name:'help wanted'}]}];
  assert.deepEqual(api.starterCandidates(rows,[5],4),[1,7]);
  assert.deepEqual(api.starterCandidates(rows,[5],1),[1]);
  assert.deepEqual(api.starterCandidates(rows,[5],0),[]);
});
