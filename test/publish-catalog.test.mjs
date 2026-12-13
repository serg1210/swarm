import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test("Generate the Pages catalog from the same registry as the CLI", async () => {
  const api = await import('../src/publish-catalog.mjs');
  assert.ok(read('src/cli.mjs').includes('./publish-catalog.mjs'));
  const registry={projects:['serg1210/swarm','org/app','org/quiet'].map(repo=>({repo,project:'core',name:repo}))};
  const rows=await api.buildCatalog(registry,[{id:'core',tasks:[]}],async e=>{
    if(e.repo==='org/quiet') throw Error('unavailable');
    return {repo:e.repo,id:'core',tasks:[{ref:'core/fix',title:'Fix',state:'open',size:'S'}]};
  });
  assert.deepEqual(rows.map(x=>[x.repo,x.available,x.tasks.length]),[['serg1210/swarm',true,0],['org/app',true,1],['org/quiet',false,0]]);
});

test('same listed pairs reach CLI and board, changed IDs cannot inherit tasks or proposal approval', async () => {
  const { registryProjects, currentRepository } = await import('../src/catalog-entries.mjs');
  const { buildCatalog } = await import('../src/publish-catalog.mjs');
  const { trackProposal } = await import('../site/track-project.mjs');
  const entry = { repo: 'org/app', repoId: 27, project: 'core', name: 'App', languages: ['JavaScript'] };
  const registry = { projects: [entry, { ...entry, repo: 'Org/App' }, { ...entry, project: 'other', repoId: -1 }] };
  assert.deepEqual(registryProjects(registry), [entry]);
  const meta = { id: 27, full_name: 'Org/App', private: false, archived: false, disabled: false };
  assert.equal(currentRepository(entry, meta), true);
  for (const patch of [{ id: 28 }, { full_name: 'Org/Other' }, { archived: true }, { private: true }, { disabled: true }]) {
    assert.equal(currentRepository(entry, { ...meta, ...patch }), false);
  }
  const restored = await buildCatalog(registry, [], async () => ({
    id: 'core', repo: entry.repo, repoId: 28, tasks: [{ ref: 'core/fix', title: 'Fix', state: 'open' }],
  }));
  assert.equal(restored.length, 1);
  assert.equal(restored[0].available, false);
  assert.deepEqual(restored[0].tasks, []);
  const approved = restored.map(p => ({ repo: p.repo, id: p.repoId }));
  assert.equal((await trackProposal({ repo: entry.repo, id: 28 }, async () => [], approved)).state, 'missing');
  assert.equal((await trackProposal({ repo: entry.repo, id: 27 }, async () => [], approved)).state, 'listed');
});
