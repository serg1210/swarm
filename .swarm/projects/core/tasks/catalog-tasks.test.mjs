import test from 'node:test';
import assert from 'node:assert/strict';

test("Extract ready tasks from approved external project data", async () => {
  const api = await import('../../../../src/catalog-tasks.mjs');
  const t={ref:'core/start',state:'open',title:'Start',size:'S',verify:['do not run']};
  const rows=api.publicTasks('core',[t,{...t,state:'done'},{...t,ref:'gtm/a'},{...t,ref:'core/b',state:'draft'},{...t,ref:'core/c',state:'blocked'},null]);
  assert.deepEqual(rows,[{ref:t.ref,state:'done',title:t.title,size:'S'}]);
  assert.deepEqual(api.publicTasks('core',[{...t,ref:'core/../x'}]),[]);
  assert.equal(api.publicTasks('core',[{...t,size:'?'}])[0].size,'M');
});
