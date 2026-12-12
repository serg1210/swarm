import test from 'node:test';
import assert from 'node:assert/strict';

test("Keep approved projects visible when their task data is unavailable", async () => {
  const api = await import('../../../../src/catalog-snapshot.mjs');
  const e=repo=>({repo,project:'core',key:repo+'#core',name:repo});
  const rows=api.catalogSnapshot([e('serg1210/swarm'),e('org/app'),e('two/app')],[
    {id:'core',tasks:[{ref:'core/home'}]}, {repo:'Org/App',id:'core',name:'spoof',tasks:[{ref:'core/away'}],milestones:[1]},
    {repo:'unknown/app',id:'core',tasks:[]}]);
  assert.deepEqual(rows.map(r=>[r.key,r.available,r.tasks.map(t=>t.ref)]),[
   ['serg1210/swarm#core',true,['core/home']],['org/app#core',true,['core/away']],['two/app#core',false,[]]]);
  assert.equal(rows[1].name,'org/app');
  assert.deepEqual(rows[1].milestones,[1]);
  assert.equal(rows[2].id,'core');
});
