import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL('../../../../' + path, import.meta.url), 'utf8');

test("Let visitors submit a project to GitHub from the public site", async () => {
  const api = await import('../../../../site/submit-project.mjs');
  assert.ok(read('site/index.html').includes('./submit-project.mjs'));
  const lookup=async slug=>({status:200,data:{id:12,full_name:slug,private:false,archived:false,disabled:false}});
  const result=await api.prepareProposal('Org/App','Fix links',lookup);
  assert.equal(result.state,'draft');
  assert.equal(new URL(result.url).searchParams.get('title'),'[Project] org/app');
  assert.ok(!(await api.prepareProposal('org/app','Fix',async()=>({status:404}))).url);
  let calls=0;
  await api.prepareProposal('org/app/issues','Fix',async()=>{calls++});
  assert.equal(calls,0);
});
