import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fingerprint, signDoc } from '../src/identity.mjs';
import { buildReceipt } from '../src/receipt.mjs';
import { receiptPath } from '../src/project.mjs';
import { sha256 } from '../src/util.mjs';
import { diffSummary } from '../src/verify.mjs';
import { githubAuthority, publication } from '../src/board/github-authority.mjs';

function identity() {
  const keys = generateKeyPairSync('ed25519');
  const publicKey = keys.publicKey.export({format:'der',type:'spki'}).toString('base64');
  return { publicKey, handle:'worker', id:fingerprint(publicKey),
    privateKey:keys.privateKey.export({format:'der',type:'pkcs8'}).toString('base64') };
}
const user = identity();
const genesis = '0'.repeat(40);
const contract = sha256('task');
const params = {expected:genesis,worker:user.publicKey,base:'b'.repeat(40),contract,expires:100};
const ref = 'heads/swarm-authority-v1/core/example';
const root = 'repositories/123/git/';

// Model Git Data with a single parent per new commit. No automatic retries.
function board() {
  const db = new Map([[genesis,{sha:genesis,tree:{sha:'a'.repeat(40)}}]]);
  const state = {now:10,tip:genesis};
  async function api(method, endpoint, body) {
    if (method === 'GET' && endpoint === root+'ref/'+ref)
      return {ref:'refs/'+ref,object:{sha:state.tip,type:'commit'}};
    if (method === 'GET') return db.get(endpoint.slice((root+'commits/').length));
    if (method === 'POST') {
      assert.equal(endpoint,root+'commits');
      const sha = sha256(JSON.stringify(body)).slice(0,40);
      db.set(sha,{sha,tree:{sha:body.tree},parents:body.parents.map(sha=>({sha})),message:body.message});
      return {sha};
    }
    assert.equal(method,'PATCH');
    assert.equal(endpoint,root+'refs/'+ref);
    assert.equal(body.force,false);
    if (state.before) {
      const hook = state.before;
      delete state.before;
      await hook();
    }
    if (state.tip !== db.get(body.sha).parents[0].sha) throw Error('non-fast-forward');
    state.tip = body.sha;
    if (state.lost) throw Error('lost reply');
  }
  const open = () => githubAuthority({api,repoId:123,task:'core/example',genesis,clock:()=>state.now});
  return {state,open,db,...open()};
}
const binding = grant => ({repoId:123,contract,attempt:grant.sha,epoch:grant.record.epoch});
function candidate(grant) {
  const receipt = signDoc({v:1,kind:'receipt',base:params.base,task:'example',project:'core',authority:binding(grant)},user);
  const head = 'c'.repeat(40);
  return {receipt,head,pr:7,envelope:publication(grant.sha,receipt,7,head,user)};
}

test('competing writers on one parent, stale release and stale evidence from the same key',async()=>{
  const b = board();
  const results = await Promise.allSettled([b.claim(params),b.open().claim(params)]);
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
  const first = await b.read();
  const freed = await b.revoke(first.sha);
  const next = await b.claim({...params,expected:freed.sha});
  assert.equal(next.record.epoch,2);
  await assert.rejects(b.revoke(first.sha),/stale/);
  const stale = candidate(first);
  await assert.rejects(b.publish(stale),/mismatch/);
  stale.envelope = publication(next.sha,stale.receipt,7,stale.head,user);
  await assert.rejects(b.publish(stale),/mismatch/);
  assert.equal((await b.read()).sha,next.sha);
});

test('revocation and replacement after the publication read prevent a stale write',async()=>{
  const b = board();
  const first = await b.claim(params);
  b.state.before = async()=>{
    const free = await b.revoke(first.sha);
    await b.claim({...params,expected:free.sha});
  };
  await assert.rejects(b.publish(candidate(first)),/non-fast-forward/);
  assert.equal((await b.read()).record.epoch,2);
});

test('expired, forged, cross-key, and missing authority evidence fail closed',async()=>{
  const b = board();
  const grant = await b.claim(params);
  const c = candidate(grant);
  await assert.rejects(b.gate(c),/no matching/);
  await assert.rejects(b.publish({...c,envelope:{...c.envelope,pr:8}}),/invalid evidence/);
  await assert.rejects(b.publish({...c,envelope:publication(grant.sha,c.receipt,7,c.head,identity())}),/mismatch/);
  b.state.now = 100;
  await assert.rejects(b.publish(c),/inactive/);
  b.state.tip = undefined;
  await assert.rejects(b.gate(c),/invalid ref/);
});

test('real Git receipt passes only on the pinned PR, head, base and contract after publication',async t=>{
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(),'authority-'));
  t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
  const git = (...args)=>execFileSync('git',['-c','user.name=test','-c','user.email=test@example.invalid',...args],{cwd,encoding:'utf8'}).trim();
  const commit = () => { git('add','-A'); git('commit','--allow-empty','-qm','test'); return git('rev-parse','HEAD'); };
  git('init','-q');
  const base = commit();
  const b = board();
  const grant = await b.claim({...params,base});
  const task = {id:'example',paths:['example.txt']};
  const project = {id:'core',tasks:[task],protect:[],limits:{maxFilesChanged:1,maxDiffLines:4}};
  fs.writeFileSync(path.join(cwd,'example.txt'),'hello\n');
  const work = commit();
  const receipt = buildReceipt({project,task,base,work,tree:git('rev-parse','HEAD^{tree}'),
    diff:await diffSummary(cwd,base,work),agent:{runner:'test'},verify:{results:[]},
    attempts:1,identity:user,authority:binding(grant)});
  const file = path.join(cwd,receiptPath('core','example',user.id));
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,JSON.stringify(receipt));
  const head = commit();
  const envelope = publication(grant.sha,receipt,42,head,user);
  const request = {pr:42,head,envelope,receipt};
  const event = {cwd,projects:[project],base,contract,pr:42,head,envelope};
  await assert.rejects(b.gate(event),/no matching/);
  b.state.lost = true;
  const published = await b.publish(request);
  assert.equal((await b.open().publish(request)).sha,published.sha);
  assert.equal((await b.open().gate(event)).ok,true);
  for (const patch of [{pr:43},{head:work},{base:work},{contract:sha256('other')},{envelope:null}])
    await assert.rejects(b.gate({...event,...patch}));
  await assert.rejects(b.revoke(grant.sha));
  await assert.rejects(b.claim({...params,expected:published.sha}));
});

test('unrelated or rewritten history cannot establish grant authority',async()=>{
  const b = board();
  const grant = await b.claim(params);
  const freed = await b.revoke(grant.sha);
  const prior = b.db.get(grant.sha);
  prior.tree.sha = 'f'.repeat(40);
  await assert.rejects(b.read(),/tree changed/);
  prior.tree.sha = 'a'.repeat(40);
  const commit = b.db.get(freed.sha);
  const record = JSON.parse(commit.message);
  commit.message = JSON.stringify({...record,epoch:7});
  await assert.rejects(b.read(),/invalid terminal transition/);
  const orphan = 'f'.repeat(40);
  commit.parents = [{sha:orphan}];
  commit.message = JSON.stringify({...record,parent:orphan});
  await assert.rejects(b.read(),/invalid commit/);
});
