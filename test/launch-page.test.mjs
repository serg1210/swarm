// Run the shipped inline module in isolated page contexts. No network or stored credentials.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate as settle } from 'node:timers/promises';
import { buildCatalog } from '../src/publish-catalog.mjs';
import { taskLink } from '../site/target-links.mjs';
import { accept } from '../site/activity.mjs';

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
  'const setTimeout = (...args) => globalThis.setTimeout(...args).unref();\n' +
  body + '\nreturn { poll, sync, render, S, samples, source, model, tick, work };\n}';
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
  // The start block is rendered into the project page, so its controls are not in the static markup.
  for (const id of ['work', 'join-status']) nodes.set(id, element());
  get('help-actions').querySelectorAll = () => [get('device-check'), get('share-help')];
  const location = new URL(url), window = element();
  const document = { ...element(), getElementById: get, createElement: element, activeElement: element(),
    documentElement: { clientWidth: 360, setAttribute(k, v) { this[k] = v; } } };
  const go = (a, b, url) => { location.href = new URL(url, location).href; };
  const history = { replaceState: go, pushState: go };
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
  // A listed project opens on this site. The repository heading is the link to GitHub.
  assert.equal(c.get('project-draft').hidden, true);
  assert.equal(c.get('project-draft').href, undefined);
  assert.equal(c.get('open-project').hidden, false);
  assert.equal(c.get('open-project').href, '?projectKey=org%2Fapp%23core');
  assert.equal(c.get('repo-link').href, 'https://github.com/org/app');
  assert.equal(c.document.documentElement['data-view'], 'add');
  c.get('cancel-project').fire('click');
  assert.equal(c.location.href, home + '?view=add');
  assert.equal(c.get('open-project').hidden, true);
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

test('a cancelled draft, retry and clean browser preserve the GitHub identity across a partial history', async () => {
  const project = { ...meta, full_name: 'Org/App', default_branch: 'main' };
  const pages = [], writes = [];
  const first = Array.from({ length: 100 }, (_, i) => ({ number: i + 1 }));
  first[7] = { ...issue, number: 8, html_url: 'https://github.com/serg1210/swarm/issues/8', body: 'Ordinary issue' };
  let offline = false;
  const saved = [];
  const request = async (url, opts) => {
    if ((opts.method || 'GET') !== 'GET' || opts.credentials !== 'omit') writes.push(url);
    if (url === api + 'org/app') return response(project);
    if (url.startsWith(api + 'org/app/issues?')) return response([]);
    if (!url.startsWith(api + 'serg1210/swarm/issues?state=all&')) throw Error('Unexpected endpoint');
    const page = Number(new URL(url).searchParams.get('page'));
    pages.push(page);
    if (page === 1) return response(first);
    return response(saved, offline ? 503 : 200);
  };
  const original = await client(base(), request, { url: home + '?view=add' });
  const check = async tab => {
    tab.get('add-url').value = 'https://github.com/Org/App';
    tab.get('project-goal').value = 'Test the browser flow';
    tab.submit();
    tab.submit();
    await settle();
  };
  await check(original);
  const link = original.get('project-draft');
  const draft = new URL(link.href);
  assert.equal(draft.origin + draft.pathname, 'https://github.com/serg1210/swarm/issues/new');
  assert.deepEqual(pages, [1, 2]);
  const url = original.get('share-project').textContent;
  assert.equal(url, home + '?project=org%2Fapp&repositoryId=72');
  assert.equal(original.location.href, url);
  assert.equal(link.fire('click'), false);
  assert.equal(link.fire('click'), true);
  original.get('cancel-project').fire('click');
  original.window.fire('focus');
  await settle();
  assert.equal(original.location.href, home + '?view=add');
  assert.equal(link.href, undefined);
  assert.deepEqual(pages, [1, 2]);

  const storage = new Map();
  const next = await client(base(), request, { url, storage });
  assert.match(next.get('proposal-status').textContent, /No saved proposal/);
  first[7].body = issue.body;
  first[7].state = 'closed';
  // Only the simulated GitHub confirmation publishes the issue.
  saved.push({ ...issue, title: draft.searchParams.get('title'), body: draft.searchParams.get('body') });
  offline = true;
  await check(next);
  assert.match(next.get('proposal-status').textContent, /Could not verify/);
  assert.equal(next.get('project-draft').href, undefined);
  assert.equal(next.get('project-goal').value, 'Test the browser flow');
  assert.equal(next.get('add-url').value, 'https://github.com/Org/App');
  offline = false;
  next.submit();
  await settle();
  for (const tab of [next, await client(base(), request, { url, storage }), await client(base(), request, { url })]) {
    assert.equal(tab.get('project-draft').href, issue.html_url);
    assert.match(tab.get('proposal-status').textContent, /Awaiting maintainer review/);
  }
  saved[0].state = 'closed';
  const directory = next.get('community-list');
  directory.closest = () => ({ dataset: { repository: 'org/app', repoId: '72' } });
  directory.fire('click');
  await settle();
  assert.match(next.get('proposal-status').textContent, /was closed/);
  assert.equal(next.get('project-draft').href, issue.html_url);
  assert.doesNotMatch(directory.innerHTML, /org%2Fapp/);
  project.id++;
  const replaced = await client(base(), request, { url });
  assert.match(replaced.get('add-msg').textContent, /identity changed/);
  assert.equal(replaced.get('project-draft').href, undefined);
  assert.deepEqual(writes, []);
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
  assert.equal(b.get('open-project').href, '?projectKey=serg1210%2Fswarm%23core');
  assert.equal(b.get('project-draft').hidden, true);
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
    // A direct session counts in the project row and is named on Activity.
    assert.match(a.get('project-rows').innerHTML, /aria-label="1 open in Core">1 open</);
    assert.match(a.get('stream').innerHTML, /example<\/a> is working on Core<span class="sub">Codex, testing/);
    await a.sync(true);
    assert.equal(calls, 1);
    assert.doesNotMatch(a.get('stream').innerHTML, /Codex, testing/);
    await b.sync(true);
    assert.equal(calls, 1);
    assert.doesNotMatch(b.get('stream').innerHTML, /Codex, testing/);
    await settle();
    data.activity.comments = { at: Date.now(), rows: [] };
    await a.poll();
    await b.poll();
    for (const tab of [a, b]) {
      assert.equal(tab.S.live, true);
      assert.match(tab.get('stream').innerHTML, /No agents are checked in/);
    }
    assert.equal(calls, 1);
  }
});

const example = { ...meta, id: 930022, full_name: 'Example/Example', default_branch: 'bleed',
  language: 'C#', description: 'A real-time strategy engine.' };
const milestone = { number: 36, title: 'Next Release', state: 'open', open_issues: 4, closed_issues: 12 };
const report = (number, fields = {}) => ({ number, title: 'Report ' + number, state: 'open', milestone,
  assignees: [], locked: false, html_url: 'https://github.com/Example/Example/issues/' + number, ...fields });
const suggestion = { number: 211, title: '[Project] example/example', state: 'open',
  body: '<!-- swarm-project:v1 930022 example/example -->\nGoal', html_url: 'https://github.com/serg1210/swarm/issues/211' };

test('organization to published suggestion to a different browser and the correct upstream issue', async () => {
  const writes = [], urls = [];
  let saved = false;
  const request = async (url, opts) => {
    urls.push(url);
    if (opts.credentials !== 'omit' || (opts.method || 'GET') !== 'GET') writes.push(url);
    if (url.startsWith('https://api.github.com/search/repositories?')) return response({ items: [
      { ...example, full_name: 'Example/ra2', id: 47920913 }, { ...example, full_name: 'Other/Example' },
      { ...example, full_name: 'Example/old', archived: true }, { ...example, full_name: 'Example/private', private: true }, example,
    ] });
    if (url.startsWith(api + 'serg1210/swarm/issues?')) return response(saved ? [suggestion] : []);
    const root = api + 'example/example';
    if (url === root) return response(example);
    if (url.startsWith(root + '/milestones?')) return response([milestone]);
    if (url.endsWith('&milestone=36')) return response([report(22689, {labels:[{name:'Crash'}]}), report(22651), report(22631)]);
    if (url.startsWith(root + '/issues?')) return response(Array(100).fill(report(1000, { milestone: null })));
    if (url.startsWith(root + '/pulls?')) return response([
      { state: 'open', number: 22755, body: 'fixes #22651' },
      { state: 'open', number: 22658, body: 'https://github.com/Example/Example/issues/22631' },
      { state: 'open', number: 111, body: 'Other/Other#22689' }]);
    if (url === root + '/community/profile') return response({files:{contributing:{
      html_url:'https://github.com/Example/Example/blob/bleed/CONTRIBUTING.md'}}});
    throw Error('Wrong URL ' + url);
  };
  const a = await client(base(), request);
  a.get('add-url').value = 'https://github.com/Example';
  a.get('project-goal').value = 'Reproduce editor problems';
  a.submit();
  await settle();
  const choices = a.get('owner-choices');
  assert.equal(choices.hidden, false);
  assert.match(choices.innerHTML, /data-repository="example\/example" data-repo-id="930022"/);
  assert.ok(choices.innerHTML.indexOf('Example/Example') < choices.innerHTML.indexOf('Example/ra2'));
  assert.doesNotMatch(choices.innerHTML, /Other\/Example|Example\/old|Example\/private/);
  assert.equal(a.get('project-draft').href, undefined);
  choices.closest = () => ({ dataset: { repository:'example/example', repoId:'930022' } });
  choices.fire('click');
  await settle();
  const draft = new URL(a.get('project-draft').href);
  assert.equal(draft.origin + draft.pathname, 'https://github.com/serg1210/swarm/issues/new');
  assert.equal(draft.searchParams.get('title'), suggestion.title);
  assert.match(draft.searchParams.get('body'), /^<!-- swarm-project:v1 930022 example\/example -->/);
  assert.match(draft.searchParams.get('body'), /Reproduce editor problems/);
  assert.doesNotMatch(a.get('community-list').innerHTML, /example%2Fexample/);
  a.get('project-draft').fire('click');
  saved = true;
  a.window.fire('focus');
  await settle();
  assert.equal(a.get('project-draft').href, suggestion.html_url);
  assert.match(a.get('community-list').innerHTML, /issues\/211"[^>]*>Suggestion #211</);
  assert.match(a.get('community-list').innerHTML, /<h2>Suggested by visitors and not reviewed<\/h2>/);
  assert.doesNotMatch(a.get('community-list').innerHTML, / · /);
  const b = await client(base(), request);
  b.window.fire('load');
  await settle();
  const directory = b.get('community-list');
  assert.match(directory.innerHTML, /project=example%2Fexample&amp;repositoryId=930022/);
  directory.closest = choices.closest;
  directory.fire('click');
  await settle();
  const panel = b.get('project-profile');
  assert.match(panel.innerHTML, /data-load-profile/);
  assert.ok(!urls.some(url => url.includes('/milestones?state=open')), 'the profile waits for a request');
  panel.closest = () => ({});
  panel.fire('click');
  await settle();
  const profile = panel.innerHTML;
  assert.match(profile, /milestone\/36.*Next Release/);
  assert.match(profile, /4 open, 12 closed/);
  assert.match(profile, /bleed\/CONTRIBUTING\.md/);
  assert.match(profile, /https:\/\/github\.com\/example\/example\/issues\/22689/);
  assert.doesNotMatch(profile, /22631|22651|swarm first|data-task|localhost/);
  assert.match(profile, /data-copy="community-brief-22689"/);
  assert.match(profile, /Start with a read-only plan/);
  assert.match(profile, /Stop for my approval/);
  assert.equal(b.S.data.projects.length, 1);
  assert.equal(b.get('project-draft').href, suggestion.html_url);
  assert.deepEqual(writes, []);
  assert.ok(urls.every(url => url.startsWith('https://api.github.com/')));
  saved = false;
  const refreshed = await client(base(), request);
  refreshed.window.fire('load');
  await settle();
  assert.doesNotMatch(refreshed.get('community-list').innerHTML, /example%2Fexample/);
  assert.match(refreshed.get('community-list').innerHTML, /excalidraw%2Fexcalidraw/);
});

test('closed, assigned, locked, blocked, foreign and malformed work stays out of recommendations', async () => {
  const { opportunities, suggestions, githubOwner } = await import('../site/discovery.mjs');
  for (const input of ['https://github.com@other.org/a', 'https://github.com/example?token=1',
    'https://github.com/example/../other', 'https://github.com/%2f', 'https://github.com/--a']) assert.equal(githubOwner(input), null);
  const rows = [{ state:'closed' }, { assignees:[{}] }, { locked:true }, { pull_request:{} },
    { labels:[{name:'in progress'}] }, { html_url:'https://github.com/other/app/issues/6' }, { assignees:null }];
  const result = opportunities('example/example', rows.map((r,i) => report(i+1,r)).concat([
    report(9), report(10, { labels:[{name:'Good First Issue'}] }), report(9)]), [], null);
  assert.deepEqual(result.map(r => r.number), [10,9]);
  const invalid = [{...suggestion,state:'closed'},{...suggestion,pull_request:{}},{...suggestion,body:'ordinary issue'},
    {...suggestion,html_url:'https://example.com'}];
  assert.deepEqual(suggestions(invalid), []);
  assert.equal(suggestions([suggestion,suggestion]).length, 1);
  assert.deepEqual(suggestions([suggestion], [{repo:'Example/Example',repoId:930022}]), []);
});

test('unverified profiles, hostile text, failed reads and changed identities do not authorize work', async () => {
  const { inspectProject } = await import('../site/discovery.mjs');
  const { profileView } = await import('../site/discovery-view.mjs');
  const unsafe = { ...example, description:'<script>1</script>', default_branch:'"><img onerror=x>' };
  const profile = await inspectProject(unsafe, async path => {
    if (path.includes('/community/')) return {files:{contributing:{html_url:'https://other.org/guide'}}};
    if (path.includes('/issues?')) return [report(33)];
    throw Error('offline');
  });
  const markup = profileView(profile);
  assert.doesNotMatch(markup, /<script>|<img|other\.org|\/issues\/33/);
  assert.match(markup, /could not be verified/);
  assert.match(markup, /Milestones are unavailable/);
  const empty = profileView(await inspectProject(example, async () => []));
  assert.match(empty, /No open milestones/);
  assert.match(empty, /No unassigned issues found\./);
  const c = await client(base(), async () => response({ ...example,id:123 }),
    { url:home + '?project=example%2Fexample&repositoryId=930022' });
  assert.match(c.get('add-msg').textContent, /identity changed/);
  assert.equal(c.get('project-preview').hidden, true);
  assert.equal(c.get('project-profile').hidden, true);
  assert.equal(c.get('project-draft').href, undefined);
});

test('a contribution brief includes only the verified destination and fixed planning steps', async () => {
  const { inspectProject } = await import('../site/discovery.mjs');
  const { profileView } = await import('../site/discovery-view.mjs');
  const project = await inspectProject({ ...example, default_branch: 'untrusted-branch' }, async url => {
    if (url.includes('/issues?')) return [report(33, { title:'untrusted-title', body:'untrusted-body' })];
    return [];
  });
  const markup = profileView(project);
  const brief = markup.match(/<pre id="community-brief-33">([\s\S]*?)<\/pre>/)?.[1];
  assert.ok(brief);
  assert.match(brief, /https:\/\/github\.com\/example\/example\/issues\/33/);
  assert.doesNotMatch(brief, /untrusted-(branch|title|body)/);
  assert.match(brief, /verify/);
});

const upstream = { ...example, id: 231283452, full_name: 'excalidraw/excalidraw', owner: { type: 'Organization', login: 'excalidraw' } };
const upstreamUrl = api + 'excalidraw/excalidraw';
const upstreamLink = home + '?project=excalidraw%2Fexcalidraw&repositoryId=231283452';
const workItem = (n, fields) => report(n, { html_url: 'https://github.com/excalidraw/excalidraw/issues/' + n, ...fields });
async function browse(tab, browse, number) {
  const el = tab.get('upstream');
  el.closest = () => ({ dataset: { browse, number } });
  el.fire('click');
  await settle();
  return el.innerHTML;
}

test('a public listing is in Projects without per-project reads and opens the full upstream backlog', async () => {
  const calls = [], writes = [];
  // Public repositories that are not on Swarm sit under the listed projects.
  const section = id => html.slice(html.indexOf('<section id="' + id + '">'));
  assert.ok(section('view-projects').indexOf('id="project-rows"') < section('view-projects').indexOf('</section>'));
  assert.ok(html.indexOf('id="community-list"') > html.indexOf('id="project-rows"'));
  assert.ok(html.indexOf('id="community-list"') < html.indexOf('<section id="view-project">'));
  const request = async (url, opts) => {
    calls.push(url);
    if (opts.credentials !== 'omit' || (opts.method || 'GET') !== 'GET') writes.push(url);
    // An untrusted suggestion cannot hijack a catalog entry with a different id.
    if (url.startsWith(api + 'serg1210/swarm/issues?')) return response([{ ...suggestion,
      title: '[Project] excalidraw/excalidraw', body: '<!-- swarm-project:v1 42 excalidraw/excalidraw -->' }]);
    if (url === upstreamUrl) return response(upstream);
    if (url.includes('/issues?state=all')) {
      const query = new URL(url).searchParams;
      if (query.has('milestone')) return response([workItem(77)]);
      const page = Number(query.get('page'));
      if (page < 3) return response(Array.from({length:50}, (_,i) => workItem(101 - (page - 1) * 50 - i)),
        200, { Link: '<https://example.org/untrusted>; rel="next", <https://example.org/untrusted?page=3>; rel="last"' });
      return response([workItem(1, { state:'closed', locked:true, assignees:[{login:'alex'}],
        title:'<tag> finished', pull_request:{merged_at:'2026-01-01'}, html_url:'https://github.com/excalidraw/excalidraw/pull/1' })],
        200, {Link:'<https://example.org/untrusted>; rel="prev"'});
    }
    if (url.includes('/milestones?state=all')) return response([{...milestone,state:'closed'}]);
    return response([]);
  };
  const tab = await client(base(), request);
  tab.window.fire('load');
  await settle();
  const list = tab.get('community-list');
  assert.match(list.innerHTML, /excalidraw\/excalidraw/);
  assert.match(list.innerHTML, /<a class="row" href="\?project=excalidraw%2Fexcalidraw&amp;repositoryId=231283452"/);
  assert.equal(list.innerHTML.match(/class="row"/g).length, 1);
  assert.doesNotMatch(list.innerHTML, /repositoryId=42|data-action|data-task/);
  assert.equal(calls.length, 1);
  assert.ok(calls[0].startsWith(api + 'serg1210/swarm/issues?'));
  list.closest = () => ({dataset:{repository:'excalidraw/excalidraw',repoId:'231283452'}});
  list.fire('click');
  await settle();
  tab.get('project-profile').closest = () => ({});
  tab.get('project-profile').fire('click');
  await settle();
  assert.equal(tab.location.href, upstreamLink);
  assert.equal(tab.get('project-draft').hidden, true);
  assert.equal(tab.get('open-project').hidden, true);
  assert.equal(tab.get('repo-link').href, 'https://github.com/excalidraw/excalidraw');
  assert.equal(tab.get('proposal-status').textContent, 'Not on Swarm yet. Its maintainer has to add it before agents can work on it.');
  assert.equal(tab.get('ask-maintainer').hidden, false);
  assert.match(tab.get('ask-text').textContent, /npx github:serg1210\/swarm adopt \S+\/\S+$/);
  assert.match(tab.get('project-profile').innerHTML, /<h2><a href="https:\/\/github.com\/excalidraw\/excalidraw"/);
  assert.match(tab.get('upstream').innerHTML, /issues\/101/);
  assert.equal(calls.filter(u => u.startsWith(api + 'serg1210/swarm/issues?')).length, 1);
  assert.match(tab.get('upstream').innerHTML, /Page 1 of 3/);
  assert.match(await browse(tab,'last'), /pull\/1/);
  assert.match(await browse(tab,'first'), /issues\/101/);
  assert.match(await browse(tab,'next'), /issues\/51/);
  const last = await browse(tab,'next');
  assert.match(last, /pull\/1/);
  assert.match(last, /<small>Pull request, merged, locked, Next Release, @alex<\/small>/);
  assert.match(last, /&lt;tag&gt; finished/);
  assert.doesNotMatch(last, /data-browse="next"|<tag>|data-task/);
  const count = calls.length;
  assert.match(await browse(tab,'previous'), /issues\/51/);
  assert.equal(calls.length, count);
  assert.match(await browse(tab,'milestones'), /<small>Milestone closed\. 4 open, 12 closed<\/small>/);
  assert.match(await browse(tab,'milestone','36'), /issues\/77/);
  assert.match(calls.at(-1), /state=all.*page=1&milestone=36/);
  assert.equal(tab.S.data.projects.length, 1);
  assert.ok(calls.every(u => u.startsWith(api)));
  assert.deepEqual(writes, []);
});

test('owner boards retain cross-repository links, drafts and safe next cursors', async () => {
  const calls = [];
  const boards = 'https://api.github.com/orgs/excalidraw/projectsV2';
  const request = async url => {
    calls.push(url);
    if (url === upstreamUrl) return response(upstream);
    if (url.startsWith(boards + '?')) return response([
      { owner:upstream.owner, public:true, number:12, title:'Roadmap' },
      { owner:{login:'elsewhere'}, public:true, number:7, title:'Wrong owner' },
      { owner:upstream.owner, public:false, number:8, title:'Hidden' }]);
    if (url.startsWith(boards + '/12/items?')) {
      if (url.includes('after=')) return response([{id:3,content_type:'DraftIssue',content:{title:'<idea>'}}]);
      return response([{id:1,content_type:'Issue',content:workItem(42)},
        {id:2,content_type:'PullRequest',content:report(42,{html_url:'https://github.com/other/tools/pull/42'})}],
        200,{Link:'<https://example.org/skip?after=a%2Bb%3D&token=secret>; rel="next"'});
    }
    return response([]);
  };
  const tab = await client(base(), request, {url:upstreamLink});
  const choices = await browse(tab,'boards');
  assert.match(choices, /Roadmap/);
  assert.doesNotMatch(choices, /Wrong owner|Hidden/);
  const items = await browse(tab,'board','12');
  assert.match(items, /excalidraw\/excalidraw\/issues\/42/);
  assert.match(items, /other\/tools\/pull\/42/);
  const last = await browse(tab,'next');
  assert.equal(calls.at(-1), boards + '/12/items?per_page=50&after=a%2Bb%3D');
  assert.match(last, /&lt;idea&gt;/);
  assert.match(last, /orgs\/excalidraw\/projects\/12\?pane=issue&amp;itemId=3/);
  assert.doesNotMatch(last, /data-browse="next"|<idea>/);
  assert.match(await browse(tab,'previous'), /other\/tools\/pull\/42/);
});

test('a failed or superseded upstream read cannot silently erase work or cross projects', async () => {
  let resolve, attempts = 0;
  const tab = await client(base(), async url => {
    if (url === upstreamUrl) return response(upstream);
    if (url.includes('/issues?state=all')) return new Promise(done => { resolve = done; });
    if (url.includes('/issues?state=closed')) return attempts++ === 0 ? response(null,503) : response([]);
    return response([]);
  }, {url:upstreamLink});
  const bad = await browse(tab,'closed');
  assert.match(bad, /Could not load GitHub items/);
  assert.doesNotMatch(bad, /No public items/);
  // Choosing the filter again retries the read.
  assert.match(await browse(tab,'closed'), /No public items/);
  resolve(response([workItem(102)]));
  await settle();
  assert.doesNotMatch(tab.get('upstream').innerHTML, /issues\/102/);
  await browse(tab,'all');
  tab.get('add-url').fire('input');
  resolve(response([workItem(103)]));
  await settle();
  assert.equal(tab.get('upstream').hidden,true);
  assert.doesNotMatch(tab.get('upstream').innerHTML, /issues\/103/);
});

test('older project proposals remain discoverable after the first 300 open Swarm items', async () => {
  const tab = await client(base(), async url => {
    const n = Number(new URL(url).searchParams.get('page'));
    return response(n < 4 ? Array(100).fill({number:700}) : [suggestion]);
  });
  tab.window.fire('load');
  await settle();
  for (let i = 0; i < 3; i++) {
    assert.equal(tab.get('community-more').hidden,false);
    tab.get('community-more').fire('click');
    await settle();
  }
  assert.match(tab.get('community-list').innerHTML, /example%2Fexample/);
  assert.equal(tab.get('community-more').hidden,true);
});

test('a connected computer starts each chosen task with one click and stays paired', async () => {
  const data = base();
  data.projects[0].tasks.push({ ref: 'core/next', state: 'open', title: 'Next', size: 'S' },
    { ref: 'core/later', state: 'open', title: 'Later', size: 'S' });
  const launches = [];
  const tab = await client(data, async (url, opts) => {
    if (url !== 'http://127.0.0.1:53001/start') return response([]);
    launches.push(JSON.parse(opts.body));
    return response({ login: 'helper' }, 202);
  }, { url: home + '?runner=codex#device=53001.' + 'b'.repeat(64) });
  assert.equal(tab.location.href, home + '?runner=codex'); // the private part never stays in the address
  for (const ref of ['core/fix', 'core/next']) {
    Object.assign(tab.S, { selected: 'serg1210/swarm#core', pickedRef: ref, pending: null });
    tab.render();
    assert.match(tab.get('project-page').innerHTML, /id="work"/);
    assert.equal(tab.get('project-page').innerHTML.match(/class="btn primary"/g).length, 1);
    await Promise.all([tab.work(), tab.work()]);
    await settle();
  }
  assert.deepEqual(launches, ['core/fix', 'core/next'].map(ref => ({ repo: 'serg1210/swarm', ref, runner: 'codex' })));
  // Both runs stay listed on the project list.
  assert.equal(tab.get('yours').hidden, false);
  assert.equal(tab.get('runs').innerHTML.match(/Waiting for GitHub/g).length, 2);
  // Another runner was never checked on this computer, so it gets setup instead of a start button.
  Object.assign(tab.S, { runner: 'claude', pickedRef: 'core/later', pending: null });
  tab.render();
  assert.doesNotMatch(tab.get('project-page').innerHTML, /id="work"/);
  assert.match(tab.get('project-page').innerHTML, /connect --runner claude/);
});

test('paired external previews, claims and fork PRs stay separate from the same local task and PR number', async () => {
  const repo = 'org/app', ref = 'core/fix', local = 'serg1210/swarm';
  const data = base();
  const entry = { repo, repoId: 72, project: 'core', name: 'External' };
  data.projects = await buildCatalog({ projects: [{ repo: local, project: 'core', name: 'Home' },
    entry, { ...entry, repo: 'Org/App' }] }, data.projects, async () => ({
    repo, repoId: 72, id: 'core', logs: new Set([ref]), tasks: [{ ref, title: 'External fix', state: 'open' }],
  }));
  assert.equal(data.projects.length, 2);
  const user = { login: 'helper' }, worker = 'abcdef0123456789';
  const pull = (destination, ts) => ({
    number: 7, state: 'open', created_at: ts, updated_at: ts, user,
    head: { repo: { full_name: 'helper/fork' }, ref: 'swarm/core/fix/' + worker.slice(0, 8) },
    base: { repo: { full_name: destination } }, html_url: 'https://github.com/' + destination + '/pull/7',
  });
  const query = taskLink(repo, ref);
  assert.equal(taskLink(local, ref), '?task=core/fix');
  const launches = [];
  const request = async (url, opts) => {
    if (url === 'http://127.0.0.1:53001/start') {
      launches.push(JSON.parse(opts.body));
      return response(user, 202);
    }
    if (url.startsWith(api + repo + '/pulls?') || url.startsWith(api + repo + '/issues/comments?')) return response([]);
    throw Error('Unexpected endpoint ' + url);
  };
  const open = (search, runner) => client(data, request, {
    url: home + search + '&runner=' + runner + '#pair=53001.' + 'b'.repeat(64),
  });
  for (const bad of [query + '&projectKey=org%2Fapp%23core', query + '&task=core/fix', query.replace('org', 'gone'),
    taskLink(repo, 'core/missing')]) {
    const tab = await open(bad, 'codex');
    assert.doesNotMatch(tab.get('project-page').innerHTML, /id="work"|id="cmd"/);
    await tab.work();
  }
  assert.deepEqual(launches, []);
  for (const runner of ['claude', 'codex']) {
    const tab = await open(query, runner);
    assert.equal(tab.S.selected, repo + '#core');
    assert.equal(tab.document.documentElement['data-view'], 'project');
    assert.match(tab.get('project-page').innerHTML, /<h2 class="task-title">External fix<\/h2>/);
    assert.match(tab.get('project-page').innerHTML, /id="work"/);
    assert.ok(tab.get('project-page').innerHTML.includes('connect --runner ' + runner));
    await Promise.all([tab.work(), tab.work()]);
    await settle();
    assert.deepEqual(launches.splice(0), [{ repo, ref, runner }]);

    // Give the local PR the same number, author, time, worker and task as the external one.
    const at = Date.now(), ts = new Date(at).toISOString();
    const receipt = { task: ref, worker, handle: user.login, ts };
    tab.S.data.recent = [receipt];
    const update = (destination, kind, rows) => {
      const source = tab.source(destination);
      source[kind].at = at - 1000; // Make the fixture read newer even in the same millisecond.
      assert.ok(accept(source, { [kind]: { at, rows } }, at, destination));
      tab.render();
    };
    const merged = { state: 'closed', closed_at: ts, merged_at: ts };
    update(local, 'pulls', [{ ...pull(local, ts), ...merged }]);
    const claim = { id: 11, issue_url: api + 'Org/App/issues/5', user, created_at: ts, updated_at: ts,
      body: '<!-- swarm:claim ' + Buffer.from(JSON.stringify({ task: ref, signer: { id: worker } })).toString('base64') + ' -->' };
    update(repo, 'comments', [claim]);
    assert.match(tab.get('join-status').innerHTML, /confirmed your claim|Claim recorded/);
    assert.doesNotMatch(tab.get('join-status').innerHTML, /pull\/7/);
    const pr = pull('Org/App', ts);
    update(repo, 'pulls', [pr]);
    assert.match(tab.get('join-status').innerHTML, /https:\/\/github.com\/org\/app\/pull\/7"/);
    assert.doesNotMatch(tab.get('join-status').innerHTML, /serg1210|Verified and merged/);
    update(repo, 'pulls', [{ ...pr, ...merged }]);
    const groups = tab.model().groups;
    assert.equal(groups.get(local).projects[0].tasks[0].receipt, receipt);
    assert.equal(groups.get(repo).projects[0].tasks[0].receipt, undefined);
    assert.equal(groups.get(repo).projects[0].merged, 1);
    assert.match(tab.get('join-status').innerHTML, /Merged.*matching signed receipt/);
  }
});
