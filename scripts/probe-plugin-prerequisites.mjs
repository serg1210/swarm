// Evaluate the tracked snapshot against a throwaway build. Never replace the installed plugin.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { SNAPSHOT_DIR } from '../src/update.mjs';

const root = fileURLToPath(new URL('../',import.meta.url));
const temp = fs.mkdtempSync(path.join(os.tmpdir(),'swarm-plugin-probe-'));
async function probe(dir) {
  const pkgRoot = path.join(dir,SNAPSHOT_DIR);
  const version = JSON.parse(fs.readFileSync(path.join(pkgRoot,'package.json'),'utf8')).version;
  const load = name => import(pathToFileURL(path.join(pkgRoot,'src',name+'.mjs')));
  const {loadProjects} = await load('project');
  const {openTasks} = await load('worker');
  const fixture = fs.mkdtempSync(path.join(temp,'fixture-'));
  const project = path.join(fixture,'.swarm/projects/demo');
  fs.mkdirSync(path.join(project,'tasks'),{recursive:true});
  fs.writeFileSync(path.join(project,'project.json'),'{"name":"Test"}');
  for (const name of ['a','b']) {
    const after = name === 'b' ? 'after: ["a"]\n' : '';
    fs.writeFileSync(path.join(project,'tasks',name+'.md'),'---\nstatus: ready\n'+after+'---\n');
  }
  const state = () => openTasks(loadProjects(fixture),fixture,new Map(),{taskRef:'demo/b'})[0]?.state;
  const before = state();
  const receipt = path.join(fixture,'.swarm/receipts/demo/a');
  fs.mkdirSync(receipt,{recursive:true});
  fs.writeFileSync(path.join(receipt,'test.json'),'{}');
  const after = state();
  fs.rmSync(receipt,{recursive:true});
  return {version,before,after,revoked:state()};
}
try {
  for (const item of ['src','bin','site','scripts/build-plugin.mjs','package.json']) {
    fs.cpSync(path.join(root,item),path.join(temp,item),{recursive:true});
  }
  const build = (...args) => execFileSync(process.execPath,['scripts/build-plugin.mjs',...args],{cwd:temp});
  build();
  build('--check');
  const tracked = await probe(root), candidate = await probe(temp);
  console.log(JSON.stringify({tracked,candidate}));
  assert.deepEqual([candidate.before,candidate.after,candidate.revoked],['blocked','open','blocked']);
  if (process.argv.includes('--require-tracked')) assert.deepEqual(tracked,candidate);
} finally {
  fs.rmSync(temp,{recursive:true,force:true});
}
