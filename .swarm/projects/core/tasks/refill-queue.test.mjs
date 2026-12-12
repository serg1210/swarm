import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL('../../../../' + path, import.meta.url), 'utf8');

test("Report starter shortages and propose real work to maintainers", async () => {
  const api = await import('../../../../src/refill-queue.mjs');
  assert.ok(read('src/cli.mjs').includes('./refill-queue.mjs'));
  const t={repo:'team/app',ref:'core/fix',size:'S',state:'open',claimable:true};
  const issue={number:7,state:'open',locked:false,title:'Help',assignees:[],labels:[{name:'help wanted'}]};
  const p=api.planSupply([t,t,{...t,state:'claimed',ref:'core/no'}],[issue],[],2);
  assert.deepEqual([p.count,p.shortage,p.repositories],[1,1,1]);
  assert.deepEqual(p.suggestions,[t]);
  assert.deepEqual(p.candidates,[7]);
  assert.deepEqual(api.planSupply([t],[issue],[],1).candidates,[]);
});
