import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { loadProject, verifySteps } from '../src/project.mjs';
import { loadProjectsAt } from '../src/repo.mjs';
import { signDoc } from '../src/identity.mjs';
import { generateKeyPairSync, createHash } from 'node:crypto';

const BIN = new URL('../bin/swarm.mjs', import.meta.url).pathname;
const GIT_ENV = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid', GIT_CONFIG_GLOBAL: '/dev/null' };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-retained-'));
const write = (root, f, s) => { const dest = path.join(root, f); fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, s); };
const exec = (cwd, cmd, args, env = {}) => spawnSync(cmd, args, {cwd, encoding: 'utf8', env: {...process.env,...GIT_ENV,...env},timeout:120000});
const git = (cwd,args) => {const r=exec(cwd,'git',args);assert.equal(r.status,0,r.stderr);return r.stdout.trim();};
const swarm = (root,home,args) => { const r=exec(root,process.execPath,[BIN,...args],{SWARM_HOME:path.join(tmp,home),SWARM_NO_AUTO_UPDATE:'1',SWARM_UNSAFE_NO_SANDBOX:'1',NO_COLOR:'1'}); return {...r,out:r.stdout+r.stderr}; };
const ident = () => {const {publicKey,privateKey}=generateKeyPairSync('ed25519');const publicBytes=publicKey.export({type:'spki',format:'der'});return {id:createHash('sha256').update(publicBytes).digest('hex').slice(0,16),handle:'t',publicKey:publicBytes.toString('base64'),privateKey:privateKey.export({type:'pkcs8',format:'der'}).toString('base64')};};
const manifest = (root, flag=true) => write(root,'.swarm/projects/demo/project.json',JSON.stringify({name:'Demo',paths:['src/**'],protect:['check*.mjs'],verify:[{name:'base',run:'node check-base.mjs'}],retainAcceptedChecks:flag,review:{quorum:1}}));
const task = (root,id,check,paths=['src/**']) => write(root,`.swarm/projects/demo/tasks/${id}.md`,`---\ntitle: ${id}\npaths: ${JSON.stringify(paths)}\nverify: ${JSON.stringify([{name:'accept',run:check}])}\n---\nTask ${id}\n`);
const fixture=(name,flag=true)=>{const root=path.join(tmp,name);fs.mkdirSync(root);manifest(root,flag);task(root,'one','node check-one.mjs');task(root,'two','node check-base.mjs');write(root,'check-base.mjs','');write(root,'check-one.mjs','import assert from "node:assert/strict";import fs from "node:fs";assert.equal(fs.readFileSync("src/answer","utf8").trim(),"42");');write(root,'src/answer','0\n');git(root,['init','-q','-b','main']);git(root,['add','-A']);git(root,['commit','-qm','seed']);return root;};
function receipt(root, id='one', change={}) {const worker=ident();const doc=signDoc({v:1,kind:'receipt',project:'demo',task:id,base:'a'.repeat(40),work:'b'.repeat(40),tree:'c'.repeat(40),verify:[{name:'fake',run:'exit 99',exit:0}],...change},worker);write(root,`.swarm/receipts/demo/${id}/${worker.id}.json`,JSON.stringify(doc));return worker;}
test.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
test('opt-in retains only accepted task-file commands at pinned base, deduplicates, and excludes rejected/unaccepted tasks',async()=>{
 const root=fixture('policy');const initial=git(root,['rev-parse','HEAD']);
 receipt(root);git(root,['add','-A']);git(root,['commit','-qm','accepted']);
 const p=loadProject(root,'demo');const two=p.tasks.find(t=>t.id==='two');
 assert.deepEqual(verifySteps(p,two).map(v=>v.run),['node check-base.mjs','node check-base.mjs','node check-one.mjs']);
 assert.equal(verifySteps(p,two).at(-1).name,'retained:one/accept');
 assert(!verifySteps(p,two).some(v=>v.run==='exit 99'));
 const [prior]=await loadProjectsAt(root,initial);assert.deepEqual(prior.retainedTaskIds,[]);
 const [current]=await loadProjectsAt(root,git(root,['rev-parse','HEAD']));assert.deepEqual(current.retainedTaskIds,['one']);
 assert.deepEqual(verifySteps(current,current.tasks.find(t=>t.id==='two')),verifySteps(p,two));
 manifest(root,false);assert.equal(verifySteps(loadProject(root,'demo'),two).length,2);
});
test('invalid receipts and missing accepted task definitions fail closed',()=>{
 const root=fixture('invalid');receipt(root,'one',{verify:[{exit:1}]});assert.throws(()=>loadProject(root,'demo'),/invalid accepted receipt/);
 fs.rmSync(path.join(root,'.swarm/receipts'),{recursive:true,force:true});receipt(root,'one');fs.unlinkSync(path.join(root,'.swarm/projects/demo/tasks/one.md'));assert.throws(()=>loadProject(root,'demo'),/missing its definition/);
});
function start(seed,remote,home,id,value){
 const begun=swarm(seed,home,['task','begin','--repo',remote,'--task','demo/'+id,'--agent','codex','--unsafe-no-sandbox']);
 assert.equal(begun.status,0,begun.out);
 const claim=JSON.parse(begun.stdout);assert(claim.session,begun.out);
 write(claim.workDir,'src/answer',value);
 return claim;
}
function finish(seed,home,claim){return JSON.parse(swarm(seed,home,['task','finish','--session',claim.session,'--summary','Test fixture only','--unsafe-no-sandbox']).stdout);}
const review=(root,remote,id)=>{const r=exec(root,process.execPath,[BIN,'review','--repo',remote,'--task','demo/'+id,'--runner','mock','--unsafe-no-sandbox'],{SWARM_HOME:path.join(tmp,'reviewer-'+path.basename(root)),SWARM_NO_AUTO_UPDATE:'1',SWARM_MOCK_CMD:'echo "VERDICT: APPROVE"',SWARM_UNSAFE_NO_SANDBOX:'1'});assert.equal(r.status,0,r.stdout+r.stderr);assert.match(r.stdout+r.stderr,/Review posted: approve/);};
test('actual CLI rejects a narrow task after a previously accepted check when opted in',()=>{
 const root=fixture('cli');const remote=path.join(tmp,'cli.git');git(root,['clone','--bare','-q','.',remote]);
 for(const home of ['one','two','reviewer-cli','maintainer']) assert.equal(swarm(root,home,['init','--repo',remote]).status,0);
 assert(finish(root,'one',start(root,remote,'one','one','42\n')).ok);
 review(root,remote,'one');
 const m=swarm(root,'maintainer',['merge','demo/one','--repo',remote,'--unsafe-no-sandbox']);assert.equal(m.status,0,m.out);assert.match(m.out,/Checking integrated candidate before publishing/);
 const tip=git(root,['--git-dir='+remote,'rev-parse','main']);
 const claim=start(root,remote,'two','two','0\n');
 assert(claim.verifySteps.some(v=>v.name==='retained:one/accept'));
 const denied=finish(root,'two',claim);assert.equal(denied.ok,false);assert.equal(denied.failedStep,'retained:one/accept');
 assert.equal(git(root,['--git-dir='+remote,'rev-parse','main']),tip);
 assert.equal(git(root,['--git-dir='+remote,'for-each-ref','--format=%(refname)','refs/heads/swarm']), '');
});
test('an older independently approved submission is blocked before default-branch publication when another accepted task adds its check',()=>{
 const root=fixture('stale'); // use different files to avoid merge conflicts: task one adds check-one based on src/a, src/answer interaction.
 write(root,'src/a','no\n');write(root,'check-one.mjs','import fs from "node:fs";import assert from "node:assert/strict"; if(fs.readFileSync("src/a","utf8").trim()==="yes")assert.equal(fs.readFileSync("src/answer","utf8").trim(),"0");');git(root,['add','-A']);git(root,['commit','-qm','setup']);
 const remote=path.join(tmp,'stale.git');git(root,['clone','--bare','-q','.',remote]);
 for(const home of ['stale-one','stale-two','reviewer-stale','stale-maint']) assert.equal(swarm(root,home,['init','--repo',remote]).status,0);
 const second=start(root,remote,'stale-two','two','42\n');assert(finish(root,'stale-two',second).ok);review(root,remote,'two');
 const first=start(root,remote,'stale-one','one','0\n');write(first.workDir,'src/a','yes\n');assert(finish(root,'stale-one',first).ok);review(root,remote,'one');
 const a=swarm(root,'stale-maint',['merge','demo/one','--repo',remote,'--unsafe-no-sandbox']);assert.equal(a.status,0,a.out);
 const tip=git(root,['--git-dir='+remote,'rev-parse','main']);
 const b=swarm(root,'stale-maint',['merge','demo/two','--repo',remote,'--unsafe-no-sandbox']);assert.notEqual(b.status,0,b.out);assert.match(b.out,/Integrated acceptance failed/);assert.match(b.out,/retained:one\/accept/);
 assert.equal(git(root,['--git-dir='+remote,'rev-parse','main']),tip);
});
test('current protected paths are enforced for an old, reviewed submission',()=>{
 const root=fixture('tightened');const remote=path.join(tmp,'tightened.git');git(root,['clone','--bare','-q','.',remote]);
 for(const home of ['tightened-worker','reviewer-tightened','tightened-maint']) assert.equal(swarm(root,home,['init','--repo',remote]).status,0);
 const claim=start(root,remote,'tightened-worker','one','42\n');assert(finish(root,'tightened-worker',claim).ok);review(root,remote,'one');
 const m=JSON.parse(fs.readFileSync(path.join(root,'.swarm/projects/demo/project.json'),'utf8'));m.protect.push('src/answer');write(root,'.swarm/projects/demo/project.json',JSON.stringify(m));
 git(root,['add','-A']);git(root,['commit','-qm','Tighten protection']);git(root,['push','-q',remote,'main']);
 const tip=git(root,['--git-dir='+remote,'rev-parse','main']);
 const out=swarm(root,'tightened-maint',['merge','demo/one','--repo',remote,'--unsafe-no-sandbox']);
 assert.notEqual(out.status,0,out.out);assert.match(out.out,/Current task policy rejected/);assert.match(out.out,/src\/answer is protected/);
 assert.equal(git(root,['--git-dir='+remote,'rev-parse','main']),tip);
});
test('opt-in Swarm CI refuses to certify a head-only check as a merge-queue gate',()=>{
 const root=fixture('ci');const remote=path.join(tmp,'ci.git');git(root,['clone','--bare','-q','.',remote]);
 assert.equal(swarm(root,'ci-worker',['init','--repo',remote]).status,0);
 assert(finish(root,'ci-worker',start(root,remote,'ci-worker','one','42\n')).ok);
 const tip=git(root,['rev-parse','HEAD']); const branch=git(root,['--git-dir='+remote,'for-each-ref','--format=%(refname)','refs/heads/swarm']);
 git(root,['fetch','-q',remote,branch]);git(root,['checkout','-q','--detach','FETCH_HEAD']);
 const r=swarm(root,'ci-worker',['ci','--base',tip,'--title','[swarm] Demo','--unsafe-no-sandbox']);
 assert.notEqual(r.status,0,r.out);assert.match(r.out,/local-Git-only/);
});
test('exact-tree publication rejects a replaced submission and preserves current branch',async()=>{
 const {GitBoard}=await import('../src/board/git.mjs');
 const root=fixture('cas');const remote=path.join(tmp,'cas.git');git(root,['clone','--bare','-q','.',remote]);
 // GitBoard.merge runs in this process, outside the CLI helper's GIT_ENV.
 git(root,['config','--local','user.name',GIT_ENV.GIT_COMMITTER_NAME]);
 git(root,['config','--local','user.email',GIT_ENV.GIT_COMMITTER_EMAIL]);
 const base=git(root,['rev-parse','HEAD']);
 assert.equal(swarm(root,'cas-worker',['init','--repo',remote]).status,0);
 assert(finish(root,'cas-worker',start(root,remote,'cas-worker','one','42\n')).ok);
 git(root,['remote','add','origin',remote]);git(root,['fetch','-q','origin']);
 const board=new GitBoard({mirror:{dir:root,branch:'main'},identity:ident()});const [sub]=await board.submissions();
 const fetched=await board.fetchSubmission(sub);assert.equal(fetched,sub.head);
 git(root,['checkout','-q','--detach',base]);git(root,['merge','--no-ff','-qm','candidate',sub.head]);const tree=git(root,['rev-parse','HEAD^{tree}']);
 git(root,['--git-dir='+remote,'update-ref','refs/heads/'+sub.id,base,sub.head]);
 assert.equal(await board.fetchSubmission(sub),base);
 const r=await board.merge(sub,{expectedBase:base,expectedTree:tree});assert.equal(r.merged,false);
 assert.match(r.reason,/expected base and submission/);
 assert.equal(git(root,['--git-dir='+remote,'rev-parse','main']),base);
 assert.equal(git(root,['--git-dir='+remote,'rev-parse','refs/heads/'+sub.id]),base);
});
test('new dependencies on the pinned current branch block an already reviewed stale task',()=>{
 const root=fixture('prerequisite');const remote=path.join(tmp,'prerequisite.git');git(root,['clone','--bare','-q','.',remote]);
 for(const home of ['pre-worker','reviewer-prerequisite','pre-maint']) assert.equal(swarm(root,home,['init','--repo',remote]).status,0);
 assert(finish(root,'pre-worker',start(root,remote,'pre-worker','one','42\n')).ok);review(root,remote,'one');
 const f=path.join(root,'.swarm/projects/demo/tasks/one.md');fs.writeFileSync(f,fs.readFileSync(f,'utf8').replace('title: one','title: one\nafter: ["two"]'));
 git(root,['add','-A']);git(root,['commit','-qm','New prerequisite']);git(root,['push','-q',remote,'main']);
 const tip=git(root,['--git-dir='+remote,'rev-parse','main']);
 const out=swarm(root,'pre-maint',['merge','demo/one','--repo',remote,'--unsafe-no-sandbox']);
 assert.notEqual(out.status,0,out.out);assert.match(out.out,/no longer open under the current contract/);
 assert.equal(git(root,['--git-dir='+remote,'rev-parse','main']),tip);
});
test('a currently revoked self-approval cannot satisfy the old task review quorum',async()=>{
 const root=fixture('self');const remote=path.join(tmp,'self.git');
 const f='.swarm/projects/demo/project.json';const m=JSON.parse(fs.readFileSync(path.join(root,f),'utf8'));
 m.review.ownerMayApprove=true;write(root,f,JSON.stringify(m));git(root,['add','-A']);git(root,['commit','-qm','Explicit fixture self-approval']);git(root,['clone','--bare','-q','.',remote]);
 assert.equal(swarm(root,'self-worker',['init','--repo',remote]).status,0);
 assert(finish(root,'self-worker',start(root,remote,'self-worker','one','42\n')).ok);
 // Simulate the old permitted maintainer's signed self-review without
 // invoking maintain (which would immediately merge it under old rules).
 const {GitBoard}=await import('../src/board/git.mjs');
 git(root,['remote','add','origin',remote]);git(root,['fetch','-q','origin']);
 const key=JSON.parse(fs.readFileSync(path.join(tmp,'self-worker','identity.json'),'utf8'));
 const identity={...key,id:createHash('sha256').update(Buffer.from(key.publicKey,'base64')).digest('hex').slice(0,16)};
 const board=new GitBoard({mirror:{dir:root,branch:'main'},identity});const [sub]=await board.submissions();
 const doc=signDoc({v:1,kind:'review',project:'demo',task:'one',work:git(root,['rev-parse',sub.head+'^']),submitter:identity.id,verdict:'approve',ts:new Date().toISOString()},identity);
 await board.postReview(sub,doc);
 m.review.ownerMayApprove=false;write(root,f,JSON.stringify(m));git(root,['add','-A']);git(root,['commit','-qm','Revoke self-approval']);git(root,['push','-q',remote,'main']);
 const tip=git(root,['--git-dir='+remote,'rev-parse','main']);
 const out=swarm(root,'self-worker',['merge','demo/one','--repo',remote,'--unsafe-no-sandbox']);
 assert.notEqual(out.status,0,out.out);assert.match(out.out,/Current default branch needs 1 independent approval/);
 assert.equal(git(root,['--git-dir='+remote,'rev-parse','main']),tip);
});
