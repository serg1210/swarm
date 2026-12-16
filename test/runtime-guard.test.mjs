import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../',import.meta.url));
const home = fs.mkdtempSync(path.join(os.tmpdir(),'runtime-guard-'));
process.env.SWARM_HOME = home;
test.after(() => fs.rmSync(home,{recursive:true,force:true}));
const { noteFailure, bindBase } = await import('../src/retry-budget.mjs');
const { openTasks } = await import('../src/worker.mjs');
const { tapFailures } = await import('../src/verify.mjs');
const { runtimeReport } = await import('../src/runtime-report.mjs');

test('distinct assertion diagnostics, replay, infrastructure and revision changes', () => {
  const mirror = {dir:home,base:'a'.repeat(40)};
  const task = {id:'a',ref:'core/a',status:'ready'};
  const project = {id:'core',replication:1,tasks:[task,{...task,id:'b',ref:'core/b'}]};
  const states = () => openTasks(bindBase([project],mirror.base),home,new Map()).map(r=>r.state);
  const error = name => ({name:'unit',run:'node --test',exit:1,
    failures:tapFailures("not ok 1 - "+name+"\n  ---\n  code: 'ERR_ASSERTION'\n  ...")});
  assert.deepEqual(states(),['open','open']);
  assert.equal(noteFailure(mirror,task,error('private'), 'id',1),false);
  assert.equal(noteFailure(mirror,task,error('private'), 'id',1),false);
  assert.equal(noteFailure(mirror,task,error('other'), 'id',2),false);
  assert.equal(noteFailure(mirror,task,{...error('private'),exit:124},'id',3),false);
  assert.equal(noteFailure(mirror,task,error('private'),'new run',1),true);
  assert.deepEqual(states(),['parked','open']);
  mirror.base = 'b'.repeat(40);
  assert.deepEqual(states(),['open','open']);
});

test('maintenance hosts cannot spend even if an agent calls a work tool', () => {
  const messages = ['swarm_version','swarm_donate','swarm_begin','swarm_review','swarm_maintain','swarm_brief']
    .map((name,id)=>JSON.stringify({jsonrpc:'2.0',id,method:'tools/call',params:{name,
      arguments:id===0?{}:{intent:['review','maintain'][id-3] || 'donate'}}})).join('\n')+'\n';
  for (const intent of ['version','update','auto-update']) {
    const env = {...process.env,SWARM_REQUEST_INTENT:intent,SWARM_HOME:path.join(home,'read-only')};
    const cli = (...args) => spawnSync(process.execPath,[path.join(root,'bin/swarm.mjs'),...args],
      {env,input:messages,encoding:'utf8',timeout:15000});
    const response = cli('mcp');
    assert.equal(response.status,0,response.stderr);
    const results = response.stdout.trim().split('\n').map(JSON.parse).sort((a,b)=>a.id-b.id);
    assert.equal(results.length,6);
    assert.equal(JSON.parse(results[0].result.content[0].text).channel,'mcp');
    for (const r of results.slice(1)) assert.match(r.result.content[0].text,/inspection only/);
    assert.equal(JSON.parse(cli('version','--json').stdout).channel,'cli');
    assert.match(cli('run').stderr,/inspection only/);
    assert.equal(fs.existsSync(env.SWARM_HOME),false);
  }
});

test('absent and mismatched intent never default to a donation', async () => {
  const {handle} = await import('../src/mcp.mjs');
  for (const args of [{},{intent:'update'},{intent:'donate',unattended:true},{intent:'scheduled-donation'}]) {
    const {result} = await handle({id:2,method:'tools/call',params:{name:'swarm_donate',arguments:args}});
    assert.equal(result.isError,true);
    assert.match(result.content[0].text,/intent/);
  }
});

test('staged runtime is not the running or installed version', () => {
  const release = path.join(home,'releases','99.0.0');
  for (const file of ['cli/swarm.mjs','src/cli.mjs']) {
    fs.mkdirSync(path.dirname(path.join(release,file)),{recursive:true});
    fs.writeFileSync(path.join(release,file),'');
  }
  fs.writeFileSync(path.join(release,'package.json'),JSON.stringify({name:'swarm-at-home',version:'99.0.0'}));
  fs.writeFileSync(path.join(release,'release.json'),JSON.stringify({version:'99.0.0',commit:'a'.repeat(40)}));
  const report = runtimeReport('cli');
  assert.equal(report.installedPlugin,null);
  assert.equal(report.restartNeededForStaged,true);
  assert.equal(report.newerStaged.version,'99.0.0');
  assert.notEqual(report.effective.version,'99.0.0');
});
