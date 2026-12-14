import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test("Carry the chosen repository through the whole contribution flow", async () => {
  const api = await import('../site/route-project.mjs');
  assert.ok(read('site/index.html').includes('./route-project.mjs'));
  const entries=['serg1210/swarm','org/app'].map(repo=>({repo,project:'core',key:repo+'#core',available:true,tasks:[{ref:'core/fix',state:'open'}]}));
  const q='?projectKey=org%2Fapp%23core&task=core/fix';
  const r=api.routeProject(q,entries,'codex');
  assert.equal(r.repo,'org/app');
  assert.equal(r.command,'npx github:serg1210/swarm first --repo org/app --task core/fix');
  assert.equal(api.routeProject(q,[entries[0]],'claude'),null);
  assert.equal(api.routeProject(q,[{...entries[1],available:false}],'claude'),null);
});

test('openProject finds the listed project with open tasks for a repository', async () => {
  const { openProject } = await import('../site/route-project.mjs');
  const core = {repo:'Serg1210/swarm', repoId:1, key:'Serg1210/swarm#core', available:true, tasks:[{state:'done'},{state:'open'}]};
  assert.equal(openProject([core], 'serg1210/swarm', 1), core);
  assert.equal(openProject([core], 'SERG1210/Swarm', 1), core, 'GitHub names are case-insensitive');
  assert.equal(openProject([core], 'serg1210/swarm', 2), undefined);
  assert.equal(openProject([{...core, available:false}], 'serg1210/swarm', 1), undefined);
  assert.equal(openProject([{...core, tasks:[{state:'done'}]}], 'serg1210/swarm', 1), undefined);
  assert.equal(openProject(undefined, 'serg1210/swarm', 1), undefined);
  assert.match(read('site/index.html'), /openProject\(S\.data\?\.projects, result\.repo, result\.id\)/);
});
