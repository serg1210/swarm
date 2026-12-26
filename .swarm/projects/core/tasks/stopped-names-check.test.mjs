// joinResult on its own, then the page's real script with a release comment in its data. No network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate as settle } from 'node:timers/promises';
import { joinResult } from '../../../../site/join-confirm.mjs';

const site = new URL('../../../../site/', import.meta.url);
const html = readFileSync(new URL('index.html', site), 'utf8');
const imports = [];
const body = html.split('<script type="module">')[1].split('</script>')[0]
  .replace(/import \{.*?\} from '(\.\/.*?\.mjs)';/g, (line, file) => {
    imports.push(line.replace(file, new URL(file, site).href));
    return '';
  });
const names = 'document, window, history, location, fetch, navigator, localStorage, sessionStorage';
const { mount } = await import('data:text/javascript;base64,' + Buffer.from(imports.join('\n') +
  `\nexport function mount({${names}}) {
  const addEventListener = () => {}, matchMedia = () => ({ matches: false }), setInterval = () => {};
  const setTimeout = (...args) => globalThis.setTimeout(...args).unref();
  ${body}
  return { S, work, openDock, poll };\n}`).toString('base64'));

function element() {
  return {
    dataset: {}, classList: { toggle() {} }, value: '', textContent: '', innerHTML: '', isConnected: true, hidden: false,
    querySelector: () => null, querySelectorAll: () => [], focus() {}, contains: () => false, matches: () => false,
    closest: () => null, setAttribute() {}, removeAttribute() {}, addEventListener() {}, scrollIntoView() {}, before() {},
  };
}
const storage = () => {
  const map = new Map();
  return { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k), map };
};
const home = 'https://serg1210.github.io/swarm/', core = 'serg1210/swarm#core';
const device = home + '?runner=codex#device=53001.' + 'b'.repeat(64);
const reply = (data, status = 200) => ({ ok: status === 200, status, headers: new Headers(), json: async () => structuredClone(data) });
const data = comments => ({
  generatedAt: new Date().toISOString(), recent: [], fame: [], byProject: {},
  projects: [{ id: 'core', name: 'Core', tasks: ['first', 'second', 'third'].map(id =>
    ({ ref: 'core/' + id, state: 'open', title: 'Title of ' + id, size: 'S' })) }],
  activity: { comments: { at: Date.now(), rows: comments }, pulls: { at: Date.now(), rows: [] } },
});

/** Open the page. `comments` are the public task comments its data file carries; push to add one. */
async function tab(url, comments) {
  const localStorage = storage(), sessionStorage = storage();
  const nodes = new Map([...html.matchAll(/ id="([\w-]+)"/g)].map(m => [m[1], element()]));
  const get = id => nodes.get(id) ?? (/^(tab-|row-|project-|work$|join-status$|runner$)/.test(id) ? nodes.set(id, element()).get(id) : null);
  const pane = element();
  get('dock').querySelector = selector => selector === '.d-body' ? pane : null;
  const location = new URL(url), starts = [];
  const document = { ...element(), getElementById: get, createElement: element, activeElement: element(), documentElement: { clientWidth: 1200 } };
  const history = { replaceState(a, b, to) { location.href = new URL(to, location).href; } };
  const fetch = async (to, options) => {
    if (to === 'data.json') return reply(data(comments));
    if (String(to).startsWith('http://127.0.0.1:53001/start')) {
      starts.push(JSON.parse(options.body).ref);
      return reply({ login: 'sam' }, 202);
    }
    return reply([]);
  };
  const app = mount({ document, window: element(), history, location, fetch, localStorage, sessionStorage,
    navigator: { locks: { request: (key, run) => run() } } });
  for (let i = 0; i < 5; i++) await settle();
  return { ...app, starts, location, dock: () => get('dock').innerHTML, status: () => get('join-status').innerHTML };
}

const pending = { repo: 'team/app', ref: 'app/fix', login: 'sam', sentAt: 1000 };
const claimed = { repo: 'team/app', ref: 'app/fix', login: 'Sam', kind: 'claimed', at: 1500 };
const result = (step, extra = {}) => joinResult(pending, [claimed, { ...claimed, kind: 'released', at: 3000, step, ...extra }], 6000);
const today = 'Task released. Check your terminal for the reason before retrying.';

test('a released task names the check its run did not get past', () => {
  for (const step of ['unit-tests', 'policy', 'check <b>links</b>']) {
    const { state, text } = result(step);
    assert.equal(state, 'stopped');
    assert.ok(text.includes(step), text);
    assert.match(text, /did not get past/);
    assert.match(text, /released.*terminal.*before retrying/is);
  }
  assert.match(result('agent').text, /released.*your AI stopped.*terminal.*before retrying/is);
  assert.doesNotMatch(result('agent').text, /get past/);
});

test('hidden characters in a step are not shown, and an unknown step keeps the current text', () => {
  const { text } = result('unit\u202e-tests\u0007');
  assert.match(text, /unit/);
  assert.doesNotMatch(text, /\p{C}/u);
  for (const step of [undefined, null, '', '  ', '\u200b', 7, {}]) assert.equal(result(step).text, today);
});

test('only this run\'s release is used, and the other states keep their text', () => {
  assert.equal(result('unit-tests', { login: 'pat' }).state, 'running');
  assert.equal(result('unit-tests', { ref: 'app/other' }).state, 'running');
  assert.match(joinResult(pending, [claimed], 6000, { active: true }).text, /^Running\. GitHub confirmed your claim/);
  assert.match(joinResult(pending, [], 6000).text, /^Delivered to your computer/);
  // A later claim replaces an earlier release.
  const again = [{ ...claimed, kind: 'released', at: 2000, step: 'unit-tests' }, { ...claimed, at: 3000 }];
  assert.doesNotMatch(joinResult(pending, again, 6000, { active: true }).text, /unit-tests/);
});

test('the panel a visitor started from shows the failed check', async () => {
  const comments = [], worker = 'abcdef0123456789';
  const add = (id, kind, doc) => {
    const at = new Date().toISOString();
    comments.push({ id, issue_url: 'https://api.github.com/repos/serg1210/swarm/issues/5', user: { login: 'sam' }, created_at: at, updated_at: at,
      html_url: 'https://github.com/serg1210/swarm/issues/5#issuecomment-' + id,
      body: `<!-- swarm:${kind} ${Buffer.from(JSON.stringify({ task: 'core/first', signer: { id: worker }, ...doc })).toString('base64')} -->` });
  };
  const page = await tab(home + '?task=core/first&runner=codex#pair=53001.' + 'b'.repeat(64), comments);
  await page.work();
  assert.deepEqual(page.starts, ['core/first']);
  add(11, 'claim', {});
  await new Promise(done => setTimeout(done, 5));
  add(12, 'release', { failedStep: 'unit-tests' });
  await new Promise(done => setTimeout(done, 5));
  await page.poll();
  assert.match(page.status(), /did not get past.*unit-tests/);
});
