// Run the shipped inline module in isolated page contexts. No network or stored credentials.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate as settle } from 'node:timers/promises';

const site = new URL('../site/', import.meta.url);
const html = readFileSync(new URL('index.html', site), 'utf8');
const source = html.split('<script type="module">')[1].split('</script>')[0];
const imports = [];
const body = source.replace(/import \{.*?\} from '(\.\/.*?\.mjs)';/g, (line, file) => {
  imports.push(line.replace(file, new URL(file, site).href));
  return '';
});
const page = imports.join('\n') + '\nexport function mount({document, window, history, location, fetch, navigator, localStorage}) {\n' +
  'const addEventListener = () => {}, matchMedia = () => ({matches:false}), setInterval = () => {};\n' +
  body + '\nreturn { poll, sync, render, S, samples, source, model, tick };\n}';
const { mount } = await import('data:text/javascript;base64,' + Buffer.from(page).toString('base64'));

function element() {
  const listeners = {};
  return {
    dataset: {}, classList: { toggle() {} }, value: '', textContent: '', innerHTML: '',
    isConnected: true, hidden: false, querySelector: () => null, querySelectorAll: () => [],
    focus() {}, contains: () => false, matches: () => false, closest: () => null,
    setAttribute(k, v) { this[k] = v; }, removeAttribute(k) { delete this[k]; },
    addEventListener(k, fn) { (listeners[k] ??= []).push(fn); },
    fire(k) {
      let prevented = false;
      for (const fn of listeners[k] || []) fn({ target: this, preventDefault() { prevented = true; } });
      return prevented;
    },
  };
}
const home = 'https://serg1210.github.io/swarm/';
const api = 'https://api.github.com/repos/';
const response = (data, status = 200, headers = {}) => ({
  ok: status === 200, status, headers: new Headers(headers), json: async () => structuredClone(data),
});
const base = () => ({
  generatedAt: new Date().toISOString(), recent: [], fame: [], byProject: {},
  projects: [{ id: 'core', name: 'Core', tasks: [{ ref: 'core/fix', state: 'open', title: 'Fix', size: 'S' }] }],
  activity: { comments: { at: Date.now(), rows: [] }, pulls: { at: Date.now(), rows: [] } },
});

async function client(data, request, { url = home, storage = new Map() } = {}) {
  const nodes = new Map([...html.matchAll(/ id="([\w-]+)"/g)].map(m => [m[1], element()]));
  const get = id => nodes.get(id);
  get('help-actions').querySelectorAll = () => [get('device-check'), get('share-help')];
  const location = new URL(url), window = element();
  const document = { ...element(), getElementById: get, createElement: element, activeElement: element(),
    documentElement: { clientWidth: 360 } };
  const history = { replaceState(a,b,url) { location.href = url; } };
  const localStorage = { getItem: k => storage.get(k) ?? null, setItem: (k,v) => storage.set(k,v) };
  const navigator = { locks: { request: (k, fn) => fn() } };
  const fetch = async (url, options) => url === 'data.json' ? response(data) : request(url, options);
  const app = mount({ document, window, history, location, fetch, navigator, localStorage });
  await settle();
  return { ...app, get, document, window, location, submit: () => get('add-form').fire('submit') };
}

const meta = { full_name: 'org/app', id: 72, private: false, archived: false, disabled: false };
const issue = { number: 127, title: '[Project] org/app', state: 'open',
  body: '<!-- swarm-project:v1 72 org/app -->\nHelp', html_url: 'https://github.com/serg1210/swarm/issues/127' };

test('a single draft handoff, cancellation, page two, empty storage and registry-only approval', async () => {
  let saved = false;
  const urls = [];
  const request = async (url, opts) => {
    urls.push(url);
    assert.equal(opts.credentials, 'omit');
    if (url === api + 'org/app') return response(meta);
    const path = api + 'serg1210/swarm/issues?state=all&sort=created&direction=asc&per_page=100&page=';
    if (url === path + '1') return response(Array.from({ length: 100 }, (_, i) => ({ number: i + 1 })));
    if (url === path + '2') return response(saved ? [issue] : []);
    throw Error('Wrong endpoint');
  };
  const a = await client(base(), request);
  a.get('add-url').value = 'Org/App';
  a.get('project-goal').value = 'Fix links';
  a.submit();
  a.submit();
  await settle();
  assert.equal(urls.length, 3);
  const link = a.get('project-draft');
  assert.equal(new URL(link.href).searchParams.get('title'), issue.title);
  assert.equal(link.fire('click'), false);
  assert.equal(link.fire('click'), true);
  a.window.fire('focus');
  await settle();
  assert.match(a.get('proposal-status').textContent, /No saved proposal/);
  saved = true;
  link.fire('click');
  a.document.fire('visibilitychange');
  await settle();
  assert.equal(link.href, issue.html_url);
  const url = a.get('share-project').textContent;
  assert.equal(url, home + '?project=org%2Fapp');
  const b = await client(base(), request, { url });
  assert.equal(b.get('project-draft').href, issue.html_url);
  assert.match(b.get('proposal-status').textContent, /Awaiting/);
  const approved = base();
  approved.projects.push({ id: 'core', repo: 'org/app', repoId: 72, name: 'App', tasks: [] });
  const c = await client(approved, request, { url });
  assert.match(c.get('proposal-status').textContent, /listed/);
  assert.equal(c.get('project-draft').href, 'https://github.com/org/app');
  assert.equal(c.get('project-draft').textContent, 'View repository on GitHub');
  c.get('cancel-project').fire('click');
  assert.equal(c.location.href, home);
  assert.equal(c.get('project-draft').href, undefined);
});

test('a failed read blocks new drafts, retry preserves input, edits discard late results', async () => {
  let resume, status = 503;
  const a = await client(base(), async url => {
    if (url === api + 'org/app') return response(meta);
    if (status === 0) await new Promise(r => { resume = r; });
    return response([], status || 200);
  });
  a.get('add-url').value = 'org/app';
  a.get('project-goal').value = 'Fix links';
  a.submit();
  await settle();
  assert.match(a.get('proposal-status').textContent, /Could not verify/);
  assert.equal(a.get('project-draft').href, undefined);
  assert.equal(a.get('project-goal').value, 'Fix links');
  status = 200;
  a.submit();
  await settle();
  assert.match(a.get('project-draft').href, /issues\/new/);
  status = 0;
  a.submit();
  await settle();
  a.get('add-url').value = 'other/app';
  a.get('add-url').fire('input');
  resume();
  await settle();
  assert.equal(a.get('project-preview').hidden, true);
  assert.equal(a.get('project-draft').href, undefined);
  assert.equal(a.get('check-project').disabled, false);
});

test('proposal lookups share GitHub cooldowns and still recognize the host catalog', async () => {
  const data = base(), storage = new Map();
  data.projects[0].repoId = 1461940868;
  const reset = Math.ceil(Date.now() / 1000) + 600;
  let reads = 0;
  const limited = async () => {
    reads++;
    return response(null, 403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset) });
  };
  const a = await client(data, limited, { storage });
  a.get('add-url').value = 'org/app';
  a.get('project-goal').value = 'Fix links';
  a.submit();
  await settle();
  const retry = new Date(reset * 1000 + 1000).toLocaleTimeString();
  assert.ok(a.get('add-msg').textContent.includes(retry));
  assert.equal(a.get('project-goal').value, 'Fix links');
  assert.equal(a.get('project-draft').href, undefined);
  const b = await client(data, limited, { storage, url: home + '?project=serg1210%2Fswarm' });
  assert.equal(b.get('project-draft').href, 'https://github.com/serg1210/swarm');
  assert.match(b.get('proposal-status').textContent, /listed/);
  b.get('add-url').value = 'other/app';
  b.submit();
  await settle();
  assert.ok(b.get('add-msg').textContent.includes(retry));
  assert.equal(b.get('project-draft').href, undefined);
  assert.equal(reads, 1);
});

test('rate limiting during the issue lookup hides the draft and shows the retry time', async () => {
  const a = await client(base(), async url => url === api + 'org/app' ?
    response(meta) : response(null, 429, { 'retry-after': '90' }));
  a.get('add-url').value = 'org/app';
  a.get('project-goal').value = 'Improve setup';
  a.submit();
  await settle();
  assert.match(a.get('proposal-status').textContent, /Retry after/);
  assert.equal(a.get('project-draft').href, undefined);
});

test('two tabs respect a shared throttle and recover a stopped agent through Pages', async () => {
  for (const code of [403, 429]) {
    const data = base(), storage = new Map();
    const ts = new Date(Date.now() - 5000).toISOString();
    data.activity.comments.at -= 5000;
    data.activity.comments.rows = [{ id: 9, user: { login: 'example' }, body: 'Swarm active core codex testing',
      issue_url: api + 'serg1210/swarm/issues/120', updated_at: ts, created_at: ts }];
    let calls = 0;
    const request = async () => {
      calls++;
      return response(null, code, { 'retry-after': '60' });
    };
    const a = await client(data, request, { storage });
    const b = await client(data, request, { storage });
    assert.equal(calls, 0);
    assert.match(a.get('project-rows').innerHTML, /Codex · testing/);
    await a.sync(true);
    assert.equal(calls, 1);
    assert.doesNotMatch(a.get('project-rows').innerHTML, /Codex · testing/);
    await b.sync(true);
    assert.equal(calls, 1);
    assert.doesNotMatch(b.get('project-rows').innerHTML, /Codex · testing/);
    await settle();
    data.activity.comments = { at: Date.now(), rows: [] };
    await a.poll();
    await b.poll();
    for (const tab of [a, b]) {
      assert.equal(tab.S.live, true);
      assert.doesNotMatch(tab.get('project-rows').innerHTML, /Codex · testing/);
      assert.match(tab.get('bar-work').innerHTML, /No active signals/);
    }
    assert.equal(calls, 1);
  }
});
