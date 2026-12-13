// Execute the actual page module against a small DOM and deterministic GitHub responses.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const html=readFileSync('site/index.html','utf8');
import {pathToFileURL} from 'node:url';
const modules=html.split('<script type="module">')[1].split('</script>')[0].replace(/from '(\.\/[^']+)'/g,(_,f)=>"from '"+pathToFileURL('site/'+f).href+"'");
const fake=()=>({classList:{toggle(){}},hidden:true,dataset:{},setAttribute(k,v){this[k]=v},removeAttribute(k){delete this[k]},scrollIntoView(){},showModal(){this.open=true},close(){this.open=false},querySelector:()=>null,querySelectorAll:()=>[],focus(){},select(){},contains:()=>false,
 addEventListener(key,fn){this[key]=fn},matches:()=>false,closest:()=>null,isConnected:true,replaceChildren(...children){this.children=children},
 getBoundingClientRect:()=>({left:10,right:135,width:125,height:46}),clientWidth:125,scrollWidth:125});
const dom=new Map([...html.matchAll(/ id="([\w-]+)"/g)].map(x=>[x[1],fake()]));
dom.set('ai-note',fake());
const get=id=>{assert.ok(dom.has(id), 'no element '+id);return dom.get(id)};
get('help-actions').querySelectorAll=()=>[get('device-check'),get('share-help')];
Object.assign(globalThis,{addEventListener(){},window:{...fake()},location:{search:''},setInterval(){},document:{...fake(),createElement:fake,getElementById:get,activeElement:fake(),documentElement:{clientWidth:360}},matchMedia:()=>({matches:false})});
for (const id of ['row-core','project-core','tab-Overview','tab-Tasks','tab-Versions','tab-Builders','tab-Contribute','next-slide','slide','previous','play','idea','reason','idea-draft']) dom.set(id,fake());
dom.set('work', fake());
dom.set('join-status', fake());
get('first-task').parentNode = { prepend(){} };
get('add-form').before = () => {};
location.search = '?task=core/ready&runner=codex';
location.hash = '#pair=53001.' + 'b'.repeat(64);
globalThis.history = { replaceState(){ location.hash=''; } };
let launches=0;
const pane=fake();
get('dock').querySelector=()=>pane;

document.hidden=false;
Object.defineProperty(globalThis,'localStorage',{value:{getItem:()=>null,setItem(){}}});
Object.defineProperty(globalThis,'navigator',{value:{locks:{request:(k,fn)=>fn()}}});
const data={generatedAt:new Date().toISOString(), recent:[], byProject:{},
 fame:[{handle:'past-builder', rank:1, tasks:1, linesChanged:12, costUsd:0, badges:[]}],
 projects:[{id:'core',name:'Test',tasks:[{ref:'core/pace-metric',title:'Pace',state:'open',size:'S'},{ref:'core/ready',title:'Try',state:'open',size:'S'}]}]};
const now=new Date(Date.now()-3000).toISOString();
const user={login:'example'};
const comment={id:98765,issue_url:'https://api.github.com/repos/serg1210/swarm/issues/120',body:'Swarm active core codex testing',created_at:now,updated_at:now,user};
const iso=(ms)=>new Date(Date.now()-ms).toISOString();
const expired = { ...comment, id: 98764, user: { login: 'past-builder' },
  created_at: iso(3600000), updated_at: iso(3600000) };
const marker=(kind,fields={})=> '<!-- swarm:'+kind+' '+ Buffer.from(JSON.stringify({task:'core/pace-metric',signer:{id:'test-user-1'},kind,...fields})).toString('base64')+' -->';
const claim={...comment,id:70,user:{login:'tester'},issue_url:'https://api.github.com/repos/serg1210/swarm/issues/52',created_at:iso(60000),updated_at:iso(60000),body:marker('claim')};
const progress={...claim,id:80,created_at:iso(59000),updated_at:iso(30000),body:marker('progress',{phase:'claimed',status:'Claimed, agent claude starting',step:1,total:5})};
const edit={...progress,updated_at:iso(5000),body:marker('progress',{phase:'checking',status:'Running check: unit-tests',step:3,total:5})};
const release={...claim,id:81,created_at:iso(2000),updated_at:iso(2000),body:marker('release')};
const pr={number:144,head:{ref:'feat/test'},state:'open',title:'test PR',created_at:now,updated_at:now,user};
const updatedPulls = [
  { ...pr, state: 'closed', closed_at: now },
  { ...pr, number: 145, title: 'New work' },
  { ...pr, number: 146, title: 'New draft', draft: true },
];
let read304=0, phase='live';
globalThis.fetch=async (url,opts)=>{
  if (url === 'http://127.0.0.1:53001/start') {
    assert.deepEqual(JSON.parse(opts.body), {repo:'serg1210/swarm',ref:'core/ready',runner:'codex'});
    launches++;
    return {status:202,json:async()=>({login:'example'})};
  }
  if(url==='data.json')return {ok:true,json:async()=>structuredClone(data)};
  const comments=url.includes('/issues/comments');
  if(phase==='304') {
    assert.equal(opts.headers['If-None-Match'],'test-'+comments);
    read304++;
    return {ok:false,status:304,headers:new Headers()};
  }
  const signals = phase === 'stopped' ? [release, edit, claim] : [comment, phase === 'edit' ? edit : progress, claim];
  const result = comments ? [...signals, expired] : phase === 'live' ? [pr] : updatedPulls;
  return {ok:true,status:200,json:async()=>result,headers:new Headers({etag:'test-'+comments})};
};
const smoke=`
 await new Promise(r=>setImmediate(r));
 if (!S.live || !$('project-rows').innerHTML.includes('Codex · testing') || !$('bar-work').innerHTML.includes('2 active') || !$('repo-pulls').innerHTML.includes('#144')) throw Error('failed to render project signals');
 globalThis.boardTest={S,model,render,source,accept,samples,work};
 globalThis.refreshTest=async()=>{
   for (const kind of feeds) { samples[kind].at-=400000; nextTry[REPO+':'+kind]=0; }
   await refresh();
 };
`;
try {
  await import('data:text/javascript;base64,'+Buffer.from(modules+smoke).toString('base64'));
  assert.match(get('fame').innerHTML, /past-builder/);
  assert.doesNotMatch(get('project-rows').innerHTML, /past-builder/);
  assert.doesNotMatch(get('stream').innerHTML, /past-builder/);
  assert.match(get('stream').innerHTML, /issuecomment-98765/);
  assert.match(get('project-rows').innerHTML,/Claimed, agent claude starting/);
  assert.match(get('stream').innerHTML,/step 1 of 5/);
  assert.equal(launches,0);
  assert.equal(location.hash,'');
  assert.match(get('dock').innerHTML,/Agree and start/);
  const timer = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms, ...args) => ms === 15100 ? undefined : timer(fn,ms,...args);
  await Promise.all([boardTest.work(),boardTest.work()]);
  await new Promise(resolve=>setImmediate(resolve));
  globalThis.setTimeout = timer;
  assert.equal(launches,1);
  assert.match(get('join-status').innerHTML,/Waiting for GitHub/);
  assert.doesNotMatch(get('dock').innerHTML,/Agree and start/);
  console.log('Paired page waited for consent, sent the selected Codex task once, and waited for GitHub.');
  phase='edit';
  await refreshTest();
  const links = get('repo-pulls').innerHTML;
  assert.doesNotMatch(links, /#144\b/);
  assert.ok(links.includes('href="https://github.com/serg1210/swarm/pull/145">#145 New work'));
  assert.ok(links.includes('href="https://github.com/serg1210/swarm/pull/146">#146 New draft · draft'));
  assert.match(get('bar-work').innerHTML, /2 open PRs/);
  assert.match(get('project-rows').innerHTML,/Running check: unit-tests/);
  assert.match(get('stream').innerHTML,/step 3 of 5/);
  assert.doesNotMatch(get('project-rows').innerHTML,/agent claude starting/);
  phase='304';
  await refreshTest();
  assert.equal(read304,2);
  assert.match(get('project-rows').innerHTML,/Codex · testing/);
  assert.match(get('project-rows').innerHTML,/Running check: unit-tests/);
  const { S, model, render, samples, source, accept } = boardTest;
  samples.pulls.failed = true;
  render();
  assert.match(get('repo-pulls').innerHTML, /unconfirmed/);
  assert.doesNotMatch(get('repo-pulls').innerHTML, /#145|#146/);
  assert.match(get('stream').innerHTML, /Codex · testing/);
  assert.doesNotMatch(get('project-rows').innerHTML, /data-action="contribute"/);
  samples.pulls.failed = false;
  samples.comments.at -= 130000;
  render();
  assert.doesNotMatch(get('project-rows').innerHTML,/data-line=|Codex · testing|Running check: unit-tests/);
  assert.equal(S.prs,true);
  assert.equal(S.signals,false);
  phase='stopped';
  await refreshTest();
  assert.doesNotMatch(get('project-rows').innerHTML,/data-line=|Codex · testing|Running check: unit-tests/);
  assert.match(get('bar-work').innerHTML,/No active signals/);
  const repo = 'org/app', ref = 'core/pace-metric';
  const external = { ...S.data.projects[0], repo, key: repo + '#core', name: 'Away' };
  S.data.projects.push(external);
  S.data.recent = [{task:ref,handle:'local-only',ts:iso(40000)}];
  const forkPR = { ...pr, number: 7, head: { ref: 'swarm/core/pace-metric/a0123456' } };
  const time = Date.now();
  samples.pulls.at -= 1000;
  accept(samples, { pulls: { at:time, rows:[{...forkPR, user:{login:'local-only'}}] } }, time);
  accept(source(repo), { pulls: { at:time, rows:[forkPR] } }, time, repo);
  const [home, away] = model().projects;
  assert.equal(home.tasks[0].receipt.handle,'local-only');
  assert.equal(away.tasks[0].receipt,undefined);
  assert.equal(away.tasks[0].state,'r');
  assert.equal(away.tasks[0].pr.url,'https://github.com/org/app/pull/7');
  assert.equal(away.tasks[0].pr.who,'example');
  Object.assign(S, { selected: external.key, pickedRef:ref, layer:'Contribute',
    pending:{repo,ref,login:'example',sentAt:time-60000} });
  dom.set('join-status',fake());
  render();
  assert.match(get('join-status').innerHTML,/https:\/\/github\.com\/org\/app\/pull\/7/);
  assert.doesNotMatch(get('join-status').innerHTML,/serg1210/);
  console.log('Duplicate refs and PR numbers isolated. External PR confirmation linked to its own repository.');
  console.log('Production script smoke passed. Claim, edited status, release, direct check-in, live PR link, two conditional reads, 304 reuse and disappearing check-in.');
}catch(e){console.error(e.message.slice(0,150),e.stack.split('\\n').slice(1,4).map(line=>line.slice(-90)));process.exitCode=1;}
