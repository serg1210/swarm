// Replay the reduced GitHub snapshot with the actual candidate's selector. No live writes.
// Pass candidate and main checkouts pinned to the recorded trees.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
const [candidate,dir]=process.argv.slice(2).map(x=>path.resolve(x));
const fixture=JSON.parse(fs.readFileSync(new URL('./selection-383.json',import.meta.url)));
process.env.SWARM_HOME=fs.mkdtempSync(path.join(os.tmpdir(),'selection-'));
const tree=cwd=>execFileSync('git',['rev-parse','HEAD^{tree}'],{cwd,encoding:'utf8'}).trim();
assert.equal(tree(candidate),'cbceead34320c199e9ad3b1d4b63223a9c517172');
assert.equal(tree(dir),'8cf33ec485cec066dc2612e7e5da2c13ddd2ffbb');
const mod=name=>import(pathToFileURL(path.join(candidate,'src',name+'.mjs')));
const {issueForDraft}=await mod('cli');
const {loadProjects}=await mod('project');
const mirror={dir,base:fixture.main,projects:loadProjects(dir),branch:'main'};
const board={repo:'serg1210/swarm',repoPath:'repos/serg1210/swarm',proposeTask(){throw Error('read only')},
 async api(method,url){
 assert.equal(method,'GET');
 if(url.includes('issues?state=open'))return fixture.issues;
 if(url.includes('pulls?state=open'))return fixture.prs;
 if(url.includes('pulls?state=closed'))return [];
 throw Error(url);
}};
try {
 const pick=async()=> (await issueForDraft({board,mirror},{project:'core'}))?.number;
 const original=await pick();
 fixture.prs.find(p=>p.number===386).body='#385 #336';
 const edited=await pick();
 console.log({original,edited});
 assert.equal(original,383);
 assert.equal(edited,331);
} finally {fs.rmSync(process.env.SWARM_HOME,{recursive:true,force:true})}
