import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL('../../../../' + path, import.meta.url), 'utf8');

test("Restore a saved proposal and show its actual review status", async () => {
  const api = await import('../../../../site/track-project.mjs');
  assert.ok(read('site/index.html').includes('./track-project.mjs'));
  const key={repo:'team/app',id:17},url='https://github.com/serg1210/swarm/issues/99';
  const issue={number:99,title:'[Project] team/app',body:'<!-- swarm-project:v1 17 team/app -->\nHelp',html_url:url,state:'open'};
  assert.deepEqual(await api.trackProposal(key,async()=>[issue],[]),{state:'pending',url});
  assert.equal((await api.trackProposal(key,async()=>[{...issue,state:'closed'}],[])).state,'closed');
  assert.equal((await api.trackProposal(key,async()=>[issue],[key])).state,'listed');
  assert.equal((await api.trackProposal(key,async()=>{throw Error('offline')},[])).state,'unknown');
});
