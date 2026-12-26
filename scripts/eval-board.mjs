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
const get=id=>{assert.ok(dom.has(id), 'no element '+id);return dom.get(id)};
get('help-actions').querySelectorAll=()=>[get('device-check'),get('share-help')];
Object.assign(globalThis,{addEventListener(){},window:{...fake()},location:{search:''},setInterval(){},document:{...fake(),createElement:fake,getElementById:get,activeElement:fake(),documentElement:{clientWidth:360,setAttribute(k,v){this[k]=v}}},matchMedia:()=>({matches:false})});
// The project page and the suggestion dialog are rendered, so their controls are not in the static markup.
for (const id of ['tab-Tasks','tab-Overview','tab-Versions','tab-Contributors','project-name','work','join-status','idea','reason','idea-draft']) dom.set(id,fake());
const pageEvents = new EventTarget();
document.addEventListener = pageEvents.addEventListener.bind(pageEvents);
location.href = 'https://serg1210.github.io/swarm/';
location.pathname = '/swarm/';
location.search = '?task=core/ready&runner=codex';
location.hash = '#pair=53001.' + 'b'.repeat(64);
const visit = (state, title, url) => { const next = new URL(url, location.href); Object.assign(location, { href: next.href, search: next.search, hash: next.hash }); };
globalThis.history = { replaceState: visit, pushState: visit };
let launches=0;

document.hidden=false;
Object.defineProperty(globalThis,'localStorage',{value:{getItem:()=>null,setItem(){}}});
const tab=new Map();
Object.defineProperty(globalThis,'sessionStorage',{value:{getItem:k=>tab.get(k)??null,setItem:(k,v)=>tab.set(k,String(v)),removeItem:k=>tab.delete(k)}});
Object.defineProperty(globalThis,'navigator',{value:{locks:{request:(k,fn)=>fn()}}});
const data={generatedAt:new Date().toISOString(), recent:[], byProject:{},
 fame:[{handle:'past-builder', rank:1, tasks:1, linesChanged:12, costUsd:0, badges:[]}],
 projects:[{id:'core',repoId:1461940868,name:'Test',tasks:[{ref:'core/pace-metric',title:'Pace',state:'open',size:'S'},{ref:'core/ready',title:'Try',state:'open',size:'S'}]}]};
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
const proposals = [];
const historyRequests = [];
globalThis.fetch=async (url,opts)=>{
  if (url === 'http://127.0.0.1:53001/start') {
    assert.deepEqual(JSON.parse(opts.body), {repo:'serg1210/swarm',ref:'core/ready',runner:'codex'});
    launches++;
    return {status:202,json:async()=>({login:'example'})};
  }
  if (url === 'data.json') {
    // GitHub can answer a shared project lookup before Pages returns the catalog.
    await new Promise(resolve => setImmediate(resolve));
    return {ok:true, json:async()=>structuredClone(data)};
  }
  if (url === 'https://api.github.com/repos/serg1210/swarm') {
    return Response.json({ full_name: 'serg1210/swarm', id: 1461940868, private: false, disabled: false, archived: false });
  }
  if (url === 'https://api.github.com/repos/org/app') {
    return Response.json({ full_name: 'Org/App', id: 71, private: false, disabled: false, archived: false });
  }
  if (url.includes('/issues?')) {
    const endpoint = new URL(url);
    historyRequests.push(endpoint.pathname);
    if (endpoint.pathname !== '/repos/serg1210/swarm/issues') return new Response(null, { status: 404 });
    const page = Number(endpoint.searchParams.get('page'));
    return Response.json(page === 1 ? Array.from({ length: 100 }, (_, i) => ({ number: i + 1, pull_request: {} })) : proposals);
  }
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
 if (!S.live || !$('stream').innerHTML.includes('Codex, testing') || $('stream').innerHTML.split('data-line=').length !== 3 || !$('feed').innerHTML.includes('pull/144')) throw Error('failed to render project signals');
 globalThis.boardTest={S,model,render,source,accept,samples,work};
 globalThis.refreshTest=async()=>{
   for (const kind of feeds) { samples[kind].at-=400000; nextTry[REPO+':'+kind]=0; }
   await refresh();
 };
`;
try {
  await import('data:text/javascript;base64,'+Buffer.from(modules+smoke).toString('base64'));
  assert.equal(document.documentElement['data-view'], 'project');
  assert.deepEqual(historyRequests, []);
  assert.match(get('fame').innerHTML, /past-builder/);
  assert.doesNotMatch(get('project-rows').innerHTML, /past-builder/);
  assert.doesNotMatch(get('stream').innerHTML, /past-builder/);
  assert.match(get('stream').innerHTML, /issuecomment-98765/);
  assert.match(get('stream').innerHTML,/tester<\/a> is working on Pace<span class="sub">Claimed, agent claude starting/);
  assert.match(get('stream').innerHTML,/step 1 of 5/);
  assert.match(get('project-rows').innerHTML,/aria-label="1 open in Test">1 open</);
  assert.equal(launches,0);
  assert.equal(location.hash,'');
  assert.match(tab.get('serg1210/swarm/pair/v1'),/53001/);
  assert.match(get('project-page').innerHTML,/<h2 class="task-title">Try<\/h2>.*Agree and start this task/s);
  assert.equal(get('project-page').innerHTML.match(/class="btn primary"/g).length, 1);
  // With the read budget used up, the project page still offers the paired task from the snapshot,
  // says the computer checks that it is open, and the start goes through without GitHub reads.
  boardTest.samples.pulls.failed = true;
  boardTest.render();
  assert.match(get('project-page').innerHTML,/<h2 class="task-title">Try<\/h2>.*Agree and start this task.*Your computer checks that the task is open before it starts/s);
  assert.doesNotMatch(get('project-page').innerHTML,/data-task=/);
  assert.match(get('project-rows').innerHTML,/<span class="cap"><span>2 tasks</);
  const timer = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms, ...args) => ms === 60100 ? undefined : timer(fn,ms,...args);
  await Promise.all([boardTest.work(),boardTest.work()]);
  await new Promise(resolve=>setImmediate(resolve));
  globalThis.setTimeout = timer;
  boardTest.samples.pulls.failed = false;
  assert.equal(launches,1);
  assert.equal(tab.size,0);
  assert.match(get('join-status').innerHTML,/Waiting for GitHub/);
  assert.doesNotMatch(get('project-page').innerHTML,/Agree and start/);
  console.log('Paired page waited for consent, sent the selected Codex task once, and waited for GitHub.');
  phase='edit';
  await refreshTest();
  const feed = get('feed').innerHTML;
  assert.doesNotMatch(feed, /pull\/144"/);
  assert.ok(feed.includes('example opened <a href="https://github.com/serg1210/swarm/pull/145">pull request #145</a>: New work'));
  assert.ok(feed.includes('<a href="https://github.com/serg1210/swarm/pull/146">pull request #146</a>: New draft'));
  assert.match(get('repo-pulls').innerHTML, /pull\/146">New draft<[\s\S]*Draft #146[\s\S]*pull\/145">New work</);
  assert.match(get('stream').innerHTML,/Running check: unit-tests/);
  assert.match(get('stream').innerHTML,/step 3 of 5/);
  assert.doesNotMatch(get('stream').innerHTML,/agent claude starting/);
  phase='304';
  await refreshTest();
  assert.equal(read304,2);
  assert.match(get('stream').innerHTML,/Codex, testing/);
  assert.match(get('stream').innerHTML,/Running check: unit-tests/);
  const { S, model, render, samples, source, accept } = boardTest;
  samples.pulls.failed = true;
  render();
  // Dated events stay true when a read fails. What is open now is no longer claimed.
  assert.match(get('feed').innerHTML, /pull\/145/);
  assert.match(get('repo-pulls').innerHTML, /GitHub has not confirmed the open pull requests/);
  assert.doesNotMatch(get('repo-pulls').innerHTML, /pull\/14[56]/);
  assert.match(get('stream').innerHTML, /Codex, testing/);
  assert.match(get('project-rows').innerHTML, /<span class="cap"><span>2 tasks</);
  samples.pulls.failed = false;
  samples.comments.at -= 130000;
  render();
  assert.doesNotMatch(get('stream').innerHTML,/data-line=|Codex, testing|Running check: unit-tests/);
  assert.equal(S.prs,true);
  assert.equal(S.signals,false);
  phase='stopped';
  await refreshTest();
  assert.doesNotMatch(get('stream').innerHTML,/data-line=|Codex, testing|Running check: unit-tests/);
  // The home project is recognized from the page's own data, without reading GitHub's issue list.
  get('add-url').value = 'serg1210/swarm';
  get('add-form').submit({ preventDefault() {} });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(get('proposal-status').textContent, 'This project is listed.');
  assert.equal(get('open-project').href, '?projectKey=serg1210%2Fswarm%23core');
  assert.equal(get('project-draft').hidden, true);
  assert.deepEqual(historyRequests, []);
  get('add-url').value = 'https://github.com/Org/App';
  get('project-goal').value = 'Improve setup instructions';
  get('add-form').submit({ preventDefault() {} });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(historyRequests, ['/repos/serg1210/swarm/issues', '/repos/serg1210/swarm/issues']);
  const draft = new URL(get('project-draft').href);
  assert.equal(draft.origin + draft.pathname, 'https://github.com/serg1210/swarm/issues/new');
  assert.equal(draft.searchParams.get('title'), '[Project] org/app');
  assert.match(draft.searchParams.get('body'), /Improve setup instructions/);
  assert.equal(get('project-draft').hidden, false);
  assert.match(get('proposal-status').textContent, /select Create/);

  // Follow the public draft link before simulating a saved issue and returning.
  get('project-draft').click({ preventDefault() { assert.fail('First draft click was blocked'); } });
  const receipt = 'https://github.com/serg1210/swarm/issues/205';
  proposals.push({ number: 205, state: 'open', html_url: receipt,
    title: draft.searchParams.get('title'), body: draft.searchParams.get('body') });
  pageEvents.dispatchEvent(new Event('visibilitychange'));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(get('project-draft').href, receipt);
  assert.equal(get('proposal-status').textContent, 'Saved on GitHub. Awaiting maintainer review.');
  assert.equal(get('share-project').textContent, 'https://serg1210.github.io/swarm/?project=org%2Fapp');
  console.log('Project form read the second page of Swarm issues and recovered the saved proposal on return.');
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
  Object.assign(S, { selected: external.key, pickedRef:ref,
    pending:{repo,ref,login:'example',sentAt:time-60000} });
  dom.set('join-status',fake());
  render();
  assert.match(get('join-status').innerHTML,/https:\/\/github\.com\/org\/app\/pull\/7/);
  assert.doesNotMatch(get('join-status').innerHTML,/serg1210/);
  console.log('Duplicate refs and PR numbers isolated. External PR confirmation linked to its own repository.');
  console.log('Production script smoke passed. Claim, edited status, release, direct check-in, live PR link, two conditional reads, 304 reuse and disappearing check-in.');
}catch(e){console.error(e.message.slice(0,1500),e.stack.split('\n').filter(line=>line.includes('eval-board')).slice(0,3).map(line=>line.slice(-90)));process.exitCode=1;}
