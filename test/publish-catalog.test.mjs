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

test('external starter tasks need a trusted log in their own repository', async t => {
  const { buildCatalog } = await import('../src/publish-catalog.mjs');
  const registry = {projects: [{repo: 'org/app', project: 'core', name: 'App', repoId: 27}]};
  const tasks = ['fix','wait'].map(id => ({ref: 'core/' + id, title: id, state: 'open', published: true}));
  let fail = false;
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push([url, options.headers]);
    if (url === 'https://api.github.com/repos/org/app') return Response.json({ full_name: 'org/app', private: false, archived: false, disabled: false, id: 27 });
    if (url === 'https://raw.githubusercontent.com/org/app/HEAD/.swarm/site-data.json') return Response.json({projects: [{id: 'core', tasks}]});
    if (fail || !url.startsWith('https://api.github.com/repos/org/app/issues?')) throw Error('No board');
    return Response.json([{number: 9, title: '[swarm] core/fix: Fix', author_association: 'COLLABORATOR'}]);
  });
  const [app] = await buildCatalog(registry, []);
  assert.deepEqual(app.tasks.map(t => [t.ref, t.published]), [['core/fix',true],['core/wait',false]]);
  assert.ok(calls.length === 3 && calls.every(([, headers]) => !headers));
  fail = true;
  assert.equal((await buildCatalog(registry, []))[0].available, false);
});
