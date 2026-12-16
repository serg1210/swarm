// Usage: node replay.mjs PATH_TO_335 PATH_TO_347/experiments/336/compiler [pairs]
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build, git, evaluate, complete } from './gate.mjs';

const [boardRoot, fixture, pairs='10'] = process.argv.slice(2);
assert.match(pairs,/^(?:[1-9]|10)$/);
const {GitBoard} = await import(pathToFileURL(resolve(boardRoot,'src/board/git.mjs')));
const {waitsOn} = await import(pathToFileURL(resolve(boardRoot,'src/project.mjs')));
const ids = ['lex','parse','compile'];
const inventory = ids.map(id=>({id,test:readFileSync(join(fixture,'test',id+'.test.mjs'),'utf8')}));
const project = {claimTtlMinutes:2};
const taskFor = id=>({ref:'core/'+id,after:id==='compile'?['lex','parse']:[]});
const commit = (cwd,title)=>git(cwd,'-c','user.name=fixture','-c','user.email=fixture@example.invalid','commit','-qm',title);
const src = id=>'src/'+id+'.mjs';

async function trial(pair,width) {
  const dir=mkdtempSync(join(tmpdir(),'matched-'));
  const events=[];
  try {
    git(dir,'init','--bare','-q','origin');
    git(dir,'init','-q','-b','main','integrator');
    const root=join(dir,'integrator');
    writeFileSync(join(root,'inventory.json'),JSON.stringify(inventory));
    git(root,'add','inventory.json');
    commit(root,'freeze criteria');
    git(root,'remote','add','origin',join(dir,'origin'));
    git(root,'push','-q','origin','main');
    const initial=build(root);
    const started=performance.now();
    const clients=Array.from({length:width},(_,i)=>{
      const id = ['aaaaaaaa','bbbbbbbb'][i];
      git(dir,'clone','-q','-b','main','origin',id);
      return new GitBoard({mirror:{dir:join(dir,id)},identity:{id}});
    });
    const done = new Set();
    const run = async (id,client) => {
      const task=taskFor(id);
      assert.equal(waitsOn(task,done),false);
      const workDir=client.mirror.dir;
      const claim=await client.claim({task,project});
      assert.ok(claim);
      const branch=client.branchFor(task);
      git(workDir,'fetch','-q','origin','main');
      git(workDir,'checkout','-qb',branch,'origin/main');
      mkdirSync(join(workDir,'src'),{recursive:true});
      writeFileSync(join(workDir,src(id)),readFileSync(join(fixture,src(id))));
      git(workDir,'add',src(id));
      commit(workDir,id);
      const individual = inventory.filter(x=>x.id===id);
      assert.ok(complete(build(workDir),individual,evaluate(workDir,individual,[...done,id])));
      await client.submit({task,claim,branch,workDir});
      const sub=(await client.submissions()).find(x=>x.id===branch);
      assert.equal(sub.head,build(workDir).commit);
      return sub;
    };
    assert.ok(waitsOn(taskFor('compile'),done));
    // Both leaf submissions use the same starting revision in either condition.
    const leaves = width===1 ? [await run('lex',clients[0]),await run('parse',clients[0])]
      : await Promise.all([run('lex',clients[0]),run('parse',clients[1])]);
    function integrate(sub,id) {
      git(root,'fetch','-q','origin','refs/heads/'+sub.id);
      assert.equal(git(root,'rev-parse','FETCH_HEAD'),sub.head);
      assert.equal(git(root,'diff-tree','--no-commit-id','--name-only','-r',sub.head),src(id));
      git(root,'-c','user.name=fixture','-c','user.email=fixture@example.invalid','cherry-pick',sub.head);
      const suites=inventory.slice(0,done.size+1);
      const checks=evaluate(root,suites,suites.map(x=>x.id));
      assert.ok(complete(build(root),suites,checks));
      events.push({id,submission:sub.head,checks});
      done.add(id);
      git(root,'push','-q','origin','main');
    }
    integrate(leaves[0],'lex');
    assert.ok(waitsOn(taskFor('compile'),done));
    integrate(leaves[1],'parse');
    integrate(await run('compile',clients[0]),'compile');
    const target=build(root);
    const result=evaluate(root,inventory,ids);
    const elapsedMs=performance.now()-started;
    assert.ok(complete(target,inventory,result));
    assert.ok(elapsedMs<60000);
    assert.equal((await clients[0].claims()).size,3); // submitted reservations
    assert.equal((await clients[0].submissions()).length,3);
    assert.ok(!complete(target,inventory,[events[0].checks[0],...result.slice(1)]));
    assert.ok(!complete(target,inventory,result.slice(1)));
    if (pair===0) {
      // A later task can pass its own narrow check and break the accepted lexer.
      writeFileSync(join(root,src('lex')),"export function lex() { return ['5']; }\n");
      git(root,'add',src('lex'));
      commit(root,'inject regression');
      const narrow=[{id:'five',test:"import assert from 'node:assert/strict'; import {lex} from '../src/lex.mjs'; assert.deepEqual(lex('5'),['5']);"}];
      assert.ok(complete(build(root),narrow,evaluate(root,narrow,ids)));
      assert.ok(!complete(build(root),inventory,result));
      const broken=evaluate(root,inventory,ids);
      assert.ok(!complete(build(root),inventory,broken));
      assert.deepEqual(broken.map(x=>x.ok),[false,true,false]);
      console.log(JSON.stringify({negativeControl:true,width,narrowPassed:true,broken}));
    }
    console.log(JSON.stringify({pair,width,initial,target,elapsedMs,events,result,authorizedRelease:false}));
  } finally {rmSync(dir,{recursive:true,force:true});}
}
Object.assign(process.env,{GIT_AUTHOR_DATE:'2026-12-15T00:00:00Z',GIT_COMMITTER_DATE:'2026-12-15T00:00:00Z',
  GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:process.platform==='win32'?'NUL':'/dev/null'});
for(let i=0;i<Number(pairs);i++) for(const width of i%2?[2,1]:[1,2]) await trial(i,width);
