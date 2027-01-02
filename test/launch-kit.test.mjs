import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../site/launch.html', import.meta.url), 'utf8').split('<script>')[1].split('</script>')[0];
const listed = {projects:[{id:'core', repo:'serg1210/swarm', repoId:1461940868, tasks:[{state:'open'}]}]};
function studio(search = '', metadata = {}, context, board = listed, moved = false) {
  const nodes = {};
  const noop = () => {};
  const pen = context || new Proxy({
    measureText: text => ({width: text.length * 18}),
    createRadialGradient: () => ({addColorStop: noop})
  }, {get: (o,k) => o[k] ?? noop});
  const element = () => ({
    value: '', replaceChildren: noop, setAttribute: noop, focus: noop,
    checkValidity: () => true, getContext: () => pen,
    toBlob: cb => cb(new Blob(['fixture'], {type:'image/png'})),
    toDataURL: () => 'data:image/png;base64,AA=='
  });
  const get = id => nodes[id] ??= element();
  const window = {};
  const writes = [];
  runInNewContext(source, {
    document: {getElementById:get, createElement:element}, window,
    location: {search}, URLSearchParams, Option: class {}, AbortSignal, Blob,
    fetch: async url => url.endsWith('data.json') ? {ok:true, json:async () => board} :
      moved ? {ok:false, type:'opaqueredirect', status:0} : {ok:true, json:async () => ({
        full_name:'serg1210/swarm', private:false, id:1461940868, ...metadata
      })},
    navigator:{clipboard:{write: async items => writes.push(items)}},
    ClipboardItem: class {constructor(data){this.data=data}}
  });
  return {get, writes, read:window.getSwarmLaunchKit,
    confirm:()=>get('brief').onsubmit({preventDefault:noop})};
}

test('confirmation binds post, clipboard and automation to one repository', async () => {
  const {get, confirm, read, writes} = studio();
  assert.equal(read(), null);
  await confirm();
  const result = read();
  assert.match(result.text, /^I am building Swarm with people I’ve never met/);
  assert.equal(result.text.split('\n\n')[1], 'Build it with me ↓\n' + result.url);
  assert.doesNotMatch(source, /Expected|ship it|SWARM|id="eta"|id="target"|id="badge"/);
  assert.equal(result.url,'https://serg1210.github.io/swarm/?project=serg1210%2Fswarm&repositoryId=1461940868#project-preview');
  assert.ok(result.text.endsWith(result.url));
  await get('copy-all').onclick();
  const item = writes[0][0].data;
  assert.equal(await item['text/plain'].text(),result.text);
  assert.equal(item['image/png'].type,'image/png');
  get('brief').oninput({target:get('scope')});
  assert.equal(read(),null);
});
test('reject unavailable, mismatched and stale identities', async () => {
  for(const meta of [{private:true},{archived:true},{disabled:true},{full_name:'some/fork'},{id:7}]){
    const page=studio('?project=serg1210/swarm&repositoryId=1461940868&scope=Demo',meta);
    page.get('benefit').value='Play with friends.';
    await page.confirm();
    assert.equal(page.read(),null);
  }
});
test('long weighted posts and invalid repository paths cannot be exported', async () => {
  const page=studio();
  page.get('benefit').value='界'.repeat(86);
  page.get('scope').value='界'.repeat(60);
  await page.confirm();
  assert.equal(page.read(),null);
  page.get('benefit').value='Build together';
  page.get('repo').value='https://github.com/../bad';
  await page.confirm();
  assert.equal(page.read(),null);
});
test('only listed projects with open tasks get a kit; renamed repositories say they moved', async () => {
  const done = {projects:[{...listed.projects[0], tasks:[{state:'done'}]}]};
  for (const board of [{projects:[]}, done, {projects:[{...listed.projects[0], available:false}]}]) {
    const page = studio('', {}, undefined, board);
    await page.confirm();
    assert.equal(page.read(), null);
    assert.match(page.get('status').textContent, /This project is not on Swarm yet/);
  }
  const moved = studio('', {}, undefined, listed, true);
  await moved.confirm();
  assert.equal(moved.read(), null);
  assert.equal(moved.get('status').textContent, 'This repository moved. Enter its new owner/repository.');
});
