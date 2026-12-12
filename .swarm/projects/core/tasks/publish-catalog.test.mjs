import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL('../../../../' + path, import.meta.url), 'utf8');

test("Generate the Pages catalog from the same registry as the CLI", async () => {
  const api = await import('../../../../src/publish-catalog.mjs');
  assert.ok(read('src/cli.mjs').includes('./publish-catalog.mjs'));
  const registry={projects:['serg1210/swarm','org/app','org/quiet'].map(repo=>({repo,project:'core',name:repo}))};
  const rows=await api.buildCatalog(registry,[{id:'core',tasks:[]}],async e=>{
    if(e.repo==='org/quiet') throw Error('unavailable');
    return {repo:e.repo,id:'core',tasks:[{ref:'core/fix',title:'Fix',state:'open',size:'S'}]};
  });
  assert.deepEqual(rows.map(x=>[x.repo,x.available,x.tasks.length]),[['serg1210/swarm',true,0],['org/app',true,1],['org/quiet',false,0]]);
});
