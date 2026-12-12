import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL('../../../../' + path, import.meta.url), 'utf8');

test("Make Contribute start the selected task in one click after setup", async () => {
  const api = await import('../../../../site/join-project.mjs');
  assert.ok(read('site/index.html').includes('./join-project.mjs'));
  const saved={repo:'team/app',ref:'core/fix',runner:'claude'},rows=[{...saved,state:'open'}],calls=[];
  const launch=async input=>{calls.push(input);return {state:'sent'}};
  assert.equal((await api.contribute(saved,rows,false,launch)).state,'setup');
  assert.equal((await api.contribute(saved,[],true,launch)).state,'unavailable');
  assert.equal(calls.length,0);
  assert.equal((await api.contribute(saved,rows,true,launch)).state,'sent');
  assert.equal(calls.length,1);
  assert.equal(calls[0].repo,'team/app');
  assert.equal(calls[0].ref,'core/fix');
});
