// Runs the page's real script against a local start address that answers as each test asks. No network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate as settle } from 'node:timers/promises';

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
  return { S, work, openDock, render };\n}`).toString('base64'));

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
const data = () => ({
  generatedAt: new Date().toISOString(), recent: [], fame: [], byProject: {},
  projects: [{ id: 'core', name: 'Core', tasks: ['first', 'second', 'third'].map(id =>
    ({ ref: 'core/' + id, state: 'open', title: 'Title of ' + id, size: 'S' })) }],
  activity: { comments: { at: Date.now(), rows: [] }, pulls: { at: Date.now(), rows: [] } },
});

/** Open the page. `answer` decides what the computer's start address does; `sessionStorage` survives a reload. */
async function tab(url, answer, sessionStorage = storage()) {
  const localStorage = storage();
  const nodes = new Map([...html.matchAll(/ id="([\w-]+)"/g)].map(m => [m[1], element()]));
  const get = id => nodes.get(id) ?? (/^(tab-|row-|project-|work$|join-status$|runner$)/.test(id) ? nodes.set(id, element()).get(id) : null);
  const pane = element();
  get('dock').querySelector = selector => selector === '.d-body' ? pane : null;
  const location = new URL(url), starts = [];
  const document = { ...element(), getElementById: get, createElement: element, activeElement: element(), documentElement: { clientWidth: 1200 } };
  const history = { replaceState(a, b, to) { location.href = new URL(to, location).href; } };
  const fetch = async (to, options) => {
    if (to === 'data.json') return reply(data());
    if (String(to).startsWith('http://127.0.0.1:53001/start')) {
      starts.push(JSON.parse(options.body).ref);
      return answer(starts.length);
    }
    return reply([]);
  };
  const app = mount({ document, window: element(), history, location, fetch, localStorage, sessionStorage,
    navigator: { locks: { request: (key, run) => run() } } });
  for (let i = 0; i < 5; i++) await settle();
  return { ...app, starts, location, dock: () => get('dock').innerHTML, status: () => get('join-status').innerHTML };
}

const blocked = () => { throw new TypeError('Failed to fetch'); };
const accepted = () => reply({ login: 'sam' }, 202);
const start = /id="work"/, ended = /expired|already used/i;

test('a blocked first try keeps the connection, says how to allow it, and the next click starts', async () => {
  const page = await tab(device, n => n === 1 ? blocked() : accepted());
  page.openDock(core, 'Contribute', 'core/second');
  await page.work();
  assert.match(page.dock(), start, 'the start button stays');
  assert.doesNotMatch(page.status(), ended);
  assert.match(page.status(), /allow/i);
  assert.match(page.status(), /local (network )?access/i);
  assert.match(page.status(), /swarm connect/, 'and says what to do when the terminal is closed');
  await page.work();
  assert.deepEqual(page.starts, ['core/second', 'core/second']);
  assert.match(page.status(), /Delivered to your computer/);
});

test('the connection also survives a reload after a blocked try', async () => {
  const session = storage();
  const page = await tab(device, blocked, session);
  page.openDock(core, 'Contribute', 'core/first');
  await page.work();
  const reloaded = await tab(page.location.href, accepted, session);
  reloaded.openDock(core, 'Contribute', 'core/first');
  assert.match(reloaded.dock(), start);
  await reloaded.work();
  assert.deepEqual(reloaded.starts, ['core/first']);
});

test('a connection that ended, a busy computer and a one-task link behave as before', async () => {
  const expired = await tab(device, () => reply(null, 410));
  expired.openDock(core, 'Contribute', 'core/first');
  await expired.work();
  assert.doesNotMatch(expired.dock(), start);
  assert.match(expired.status(), ended);

  const busy = await tab(device, () => reply(null, 423));
  busy.openDock(core, 'Contribute', 'core/first');
  await busy.work();
  assert.match(busy.dock(), start);
  assert.match(busy.status(), /still running a task/);

  const single = await tab(home + '?task=core/first&runner=codex#pair=53001.' + 'b'.repeat(64), blocked);
  assert.match(single.dock(), start);
  await single.work();
  assert.doesNotMatch(single.dock(), start);
  assert.match(single.status(), ended);
});
