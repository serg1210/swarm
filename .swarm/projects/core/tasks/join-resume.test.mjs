import test from 'node:test';
import assert from 'node:assert/strict';

test("Resume the selected task after setup without switching work", async () => {
  const api = await import('../../../../site/join-resume.mjs');
  const saved={repo:'org/app',ref:'core/a',runner:'claude',authorized:true,extra:'ignore'};
  const row={repo:'Org/App',ref:'core/a',state:'open'};
  assert.deepEqual(api.resumeSelection(saved,[row]),{repo:row.repo,ref:row.ref,runner:'claude'});
  for(const rows of [[],[row,row],[{...row,state:'claimed'}],[{...row,repo:'elsewhere/app'}],[{...row,ref:'core/b'}]]) assert.equal(api.resumeSelection(saved,rows),null);
  assert.equal(api.resumeSelection({...saved,runner:'other'},[row]),null);
});
