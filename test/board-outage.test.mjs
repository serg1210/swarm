// Run the shipped page module twice, sharing only the storage, lock and upstreams.
// A controllable clock lets the test exercise a full rolling hour without sleeps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const site = new URL('../site/', import.meta.url);
const html = readFileSync(new URL('index.html', site), 'utf8');
const script = html.split('<script type="module">')[1].split('</script>')[0];
const imports = {};
for (const [, names, path] of script.matchAll(/import \{([^}]+)\} from '([^']+)';/g)) {
  const mod = await import(new URL(path, site));
  for (const name of names.split(',')) imports[name.trim()] = mod[name.trim()];
}
const body = script.replace(/import \{[^}]+\} from '[^']+';/g, '');
const flush = () => new Promise(resolve => setImmediate(resolve));
const element = () => ({
  classList: { toggle() {} }, dataset: {}, isConnected: true, hidden: true,
  addEventListener(key, fn) { this[key] = fn; }, contains: () => false,
  querySelector: () => null, querySelectorAll: () => [], before() {}, setAttribute() {},
});

function simulation(t) {
  const store = new Map(), tabs = [];
  let lock = Promise.resolve();
  const env = {
    now: Date.parse('2026-01-01T12:00:00Z'), reads: [], snapshots: 0,
    data: { recent: [], byProject: {}, fame: [], generatedAt: '2026-01-01T10:00:00Z',
      projects: [{ id: 'core', name: 'Home', tasks: [{ ref: 'core/one', title: 'Start', state: 'open', size: 'S' }] }] },
    comments: [], pulls: [], failures: new Set(),
  };
  t.mock.method(Date, 'now', () => env.now);
  const iso = () => new Date(env.now).toISOString();
  env.checkIn = (id = 1) => ({ id, issue_url: 'https://api.github.com/repos/serg1210/swarm/issues/120',
    user: { login: 'tester' }, created_at: iso(), updated_at: iso(), body: 'Swarm active core codex testing' });
  env.pr = number => ({ number, user: { login: 'tester' }, created_at: iso(), updated_at: iso(), state: 'open', title: 'New work' });
  env.publish = () => {
    env.data.activity = { comments: { at: env.now, rows: structuredClone(env.comments) },
      pulls: { at: env.now, rows: structuredClone(env.pulls) } };
  };
  env.tab = (options = {}) => {
    const nodes = new Map();
    const get = id => {
      if (!nodes.has(id)) nodes.set(id, element());
      return nodes.get(id);
    };
    get('first-task').parentNode = { prepend() {} };
    get('dock').querySelector = () => element();
    const window = element();
    const context = {
      ...imports, window, location: { search: options.search || '', hash: '' }, addEventListener() {}, matchMedia: () => ({ matches: false }),
      document: { ...element(), hidden: false, getElementById: get, activeElement: element(), documentElement: { clientWidth: 360 } },
      navigator: options.noLocks ? {} : { locks: { request: (_, fn) => lock = lock.then(fn) } },
      localStorage: {
        getItem: key => store.get(key) ?? null,
        setItem(key, value) {
          store.set(key, value);
          for (const other of tabs) if (other !== context) queueMicrotask(() => other.window.storage({ key }));
        },
      },
      fetch: async url => {
        if (url === 'data.json') {
          env.snapshots++;
          return { ok: true, json: async () => structuredClone(env.data) };
        }
        env.reads.push({ url, at: env.now });
        const comments = url.includes('/issues/comments');
        if (env.blocked) return { ok: false, status: 429, headers: new Headers({ 'retry-after': '300' }) };
        const fail = env.failures.has(comments ? 'comments' : 'pulls');
        const rows = comments ? env.comments : url.includes('state=open') ? env.pulls :
          Array.from({ length: 100 }, (_, i) => ({ ...env.pr(i + 200), state: 'closed' }));
        return { ok: !fail, status: fail ? 503 : 200, headers: new Headers(), json: async () => structuredClone(rows) };
      },
      Date: class extends Date { constructor(...args) { super(...(args.length ? args : [env.now])); } static now() { return env.now; } },
      AbortSignal, URL, URLSearchParams, TextDecoder, atob, setTimeout, clearTimeout, setInterval() {},
    };
    runInNewContext(body + '\nglobalThis.board = { poll, tick, source, render, model, S };', context, { filename: 'site/index.html' });
    tabs.push(context);
    return { ...context.board, get, click: () => get('check-now').click(), bar: () => get('bar-work').innerHTML };
  };
  return env;
}

test('two idle tabs retain a manual GitHub refresh after 45 minutes, recover from Pages and roll over', async t => {
  const env = simulation(t), start = env.now;
  env.pulls = [env.pr(145)];
  const a = env.tab(), b = env.tab();
  await flush();
  assert.equal(env.reads.length, 3);
  for (let minute = 1; minute <= 45; minute++) {
    env.now = start + minute * 60000;
    await Promise.all([a.poll(), b.poll()]);
    a.tick(); b.tick();
    if (minute === 15) assert.equal(env.reads.length, 3, 'avoid spending the entire hour in the first 15 minutes');
  }
  assert.equal(env.reads.length, 9);
  env.comments = [env.checkIn(1), env.checkIn(2), env.checkIn(3)];
  env.pulls = [env.pr(151)];
  await a.click();
  await flush();
  assert.equal(env.reads.length, 12);
  for (const tab of [a, b]) {
    assert.match(tab.bar(), /3 active/);
    assert.match(tab.get('repo-pulls').innerHTML, /#151/);
    assert.doesNotMatch(tab.get('repo-pulls').innerHTML, /#145/);
  }
  env.now += 121000;
  a.tick(); b.tick();
  assert.doesNotMatch(b.bar(), /3 active/);
  env.comments = [];
  env.pulls = [env.pr(155)];
  env.publish();
  const before = env.snapshots;
  await b.click();
  assert.ok(env.snapshots > before);
  assert.equal(env.reads.length, 12);
  assert.match(b.bar(), /No active signals/);
  assert.match(b.get('repo-pulls').innerHTML, /#155/);
  assert.match(b.get('refresh-note').textContent, /shared/i);
  env.now = start + 3600000;
  await a.click();
  assert.equal(env.reads.length, 15);
});

test('a failed check invalidates the same observation in both tabs until a newer reading arrives', async t => {
  const env = simulation(t);
  env.comments = [env.checkIn()];
  const a = env.tab(), b = env.tab();
  await flush();
  assert.match(b.bar(), /1 active/);
  env.now += 31000;
  env.failures.add('comments');
  await a.click();
  await flush();
  assert.doesNotMatch(a.bar(), /1 active/);
  assert.doesNotMatch(b.bar(), /1 active/);
  env.now += 31000;
  env.failures.clear();
  env.comments = [];
  await b.poll();
  await flush();
  assert.match(a.bar(), /No active signals/);
});

test('manual refresh still reads the shared snapshot without browser locks', async t => {
  const env = simulation(t);
  env.publish();
  const tab = env.tab({ noLocks: true });
  await flush();
  env.now += 10000;
  env.comments = [env.checkIn()];
  env.publish();
  await tab.click();
  assert.match(tab.bar(), /1 active/);
  assert.equal(env.reads.length, 0);
});

test('a GitHub backoff in one tab never blocks shared updates in the other', async t => {
  const env = simulation(t);
  env.blocked = true;
  const a = env.tab(), b = env.tab();
  await flush();
  assert.equal(env.reads.length, 1);
  env.now += 31000;
  env.comments = [env.checkIn()];
  env.publish();
  await b.click();
  assert.match(b.bar(), /1 active/);
  assert.match(b.get('refresh-note').textContent, /retry after/);
  await a.poll();
  assert.match(a.bar(), /1 active/);
  assert.equal(env.reads.length, 1);
});

test('the stream, footer and PR links count observed work once per repository and flag partial coverage', async t => {
  const env = simulation(t);
  const repo = 'org/app';
  env.data.projects.push({ ...env.data.projects[0], repo, name: 'External' },
    { id: 'other', repo, name: 'Other', tasks: [] });
  env.pulls = [env.pr(7)];
  env.publish();
  const tab = env.tab({ noLocks: true });
  await flush();
  assert.doesNotMatch(tab.bar(), /No active signals/);
  const claim = { ...env.checkIn(82), issue_url: 'https://api.github.com/repos/org/app/issues/2' };
  claim.body = '<!-- swarm:claim ' + Buffer.from(JSON.stringify({
    kind: 'claim', task: 'core/one', signer: { id: 'agent-87' }
  })).toString('base64') + ' -->';
  env.now += 100000;
  const remote = tab.source(repo);
  imports.accept(remote, { comments: { at: env.now, rows: [claim] },
    pulls: { at: env.now, rows: [env.pr(7)] } }, env.now, repo);
  tab.render();
  assert.match(tab.bar(), /1 active · 2 open PRs/);
  assert.match(tab.get('stream').innerHTML, /org\/app/);
  assert.match(tab.get('feed').innerHTML, /org\/app\/pull\/7/);
  assert.match(tab.get('repo-pulls').innerHTML, /org\/app\/pull\/7/);
  assert.match(tab.get('repo-pulls').innerHTML, /serg1210\/swarm\/pull\/7/);
  assert.equal(tab.get('impact-review').textContent, '1', 'the signed project summary stays scoped to Swarm');
  env.now += 111000;
  tab.tick();
  assert.match(tab.bar(), /1 active/);
  assert.match(tab.bar(), /1 open PR/);
  assert.match(tab.bar(), /partial/i);
  assert.match(tab.get('stream-h').textContent, /Agents at work/);
  assert.match(tab.get('repo-pulls').innerHTML, /unconfirmed/);
  assert.match(tab.get('repo-pulls').innerHTML, /org\/app\/pull\/7/);
  env.now += 10000;
  tab.tick();
  assert.doesNotMatch(tab.bar(), /1 active/);
  assert.doesNotMatch(tab.get('stream').innerHTML, /agent-87/);
});

test('a linked task waits for its own repository and disappears again on expiry', async t => {
  const env = simulation(t);
  const repo = 'org/app';
  env.data.projects.push({ ...env.data.projects[0], repo, name: 'External' });
  env.publish();
  const tab = env.tab({ noLocks: true, search: '?task=core/one&projectKey=org%2Fapp%23core' });
  await flush();
  const preview = () => tab.get('first-task').innerHTML;
  assert.match(preview(), /Checking task availability/);
  assert.match(tab.get('live').textContent, /Partial/);
  env.now += 121000;
  const fresh = { at: env.now, rows: [], source: 'github' };
  imports.accept(tab.source(repo), { comments: fresh, pulls: fresh }, env.now, repo);
  tab.render();
  assert.match(preview(), /data-repo="org\/app"/);
  assert.doesNotMatch(preview(), /Checking task availability/);
  env.now += 120000;
  tab.tick();
  assert.match(preview(), /Checking task availability/);
  assert.doesNotMatch(preview(), /data-preview/);
});

test('the expiry timer cannot turn a recently active tab into an idle tab before the next poll', async t => {
  const env = simulation(t);
  env.comments = [env.checkIn()];
  const tab = env.tab();
  await flush();
  assert.match(tab.bar(), /1 active/);
  assert.equal(env.reads.length, 3);
  env.now += 121000;
  tab.tick();
  assert.doesNotMatch(tab.bar(), /1 active/);
  await tab.poll();
  assert.equal(env.reads.length, 4);
  assert.match(tab.bar(), /1 active/);
  env.comments = [];
  env.now += 121000;
  tab.tick();
  await tab.poll();
  assert.match(tab.bar(), /No active signals/);
  const reads = env.reads.length;
  env.now += 121000;
  tab.tick();
  await tab.poll();
  assert.equal(env.reads.length, reads, 'a confirmed stop returns the tab to idle pacing');
});
