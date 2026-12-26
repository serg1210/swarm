// Runs the page's real script in separate tabs that share one browser's storage. No network.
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
  return { S, work, openDock };\n}`).toString('base64'));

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

/** Open the page in a new tab. Tabs of one browser share `localStorage`, never `sessionStorage`. */
async function tab(url, localStorage, sessionStorage = storage()) {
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
      return reply({ login: 'sam' }, 202);
    }
    return reply([]);
  };
  const app = mount({ document, window: { ...element(), localStorage, sessionStorage }, history, location, fetch, localStorage, sessionStorage,
    navigator: { locks: { request: (key, run) => run() } } });
  for (let i = 0; i < 5; i++) await settle();
  return { ...app, starts, location, dock: () => get('dock').innerHTML };
}

test('the link from swarm connect opens on the task chosen before connecting, ready to start', async () => {
  const browser = storage();
  const chooser = await tab(home, browser);
  chooser.openDock(core, 'Contribute', 'core/first');
  chooser.openDock(core, 'Contribute', 'core/second'); // the visitor changed their mind
  assert.match(chooser.dock(), /connect --runner claude/);

  const connected = await tab(device, browser);
  assert.match(connected.dock(), /Title of second/);
  assert.match(connected.dock(), /id="work"/);
  assert.doesNotMatch(connected.location.href, /device=/);
  assert.deepEqual(connected.starts, [], 'opening the link must not start anything by itself');
  await connected.work();
  assert.deepEqual(connected.starts, ['core/second']);
});

test('a task that was already started is not offered again by the next connection', async () => {
  const browser = storage();
  (await tab(home, browser)).openDock(core, 'Contribute', 'core/second');
  const connected = await tab(device, browser);
  await connected.work();
  assert.deepEqual(connected.starts, ['core/second']);
  assert.equal((await tab(device, browser)).S.selected, null);
});

test('other links and visits keep their own selection', async () => {
  const browser = storage();
  assert.equal((await tab(device, browser)).S.selected, null, 'nothing was chosen in this browser');
  (await tab(home, browser)).openDock(core, 'Contribute', 'core/second');
  assert.equal((await tab(home, browser)).S.selected, null, 'an ordinary visit opens no panel');
  assert.match((await tab(home + '?task=core/third', browser)).dock(), /Title of third/);
  assert.match((await tab(device, browser)).dock(), /Title of third/, 'a task opened by a shared link is remembered too');
  assert.match((await tab(device.replace('?', '?task=core/first&'), browser)).dock(), /Title of first/, 'a task in the address wins');
  const paired = await tab(home + '?task=core/first&runner=claude#pair=53001.' + 'b'.repeat(64), browser);
  assert.match(paired.dock(), /Title of first/);
  assert.match(paired.dock(), /id="work"/);
});

test('damaged or blocked storage still opens the page and the connection', async () => {
  const damaged = storage();
  (await tab(home, damaged)).openDock(core, 'Contribute', 'core/second');
  for (const key of damaged.map.keys()) damaged.map.set(key, '{"repo":["<b>"],"ref":7');
  assert.equal((await tab(device, damaged)).S.selected, null);
  const blocked = new Proxy({}, { get() { throw new DOMException('Denied', 'SecurityError'); } });
  const connected = await tab(device, blocked);
  assert.equal(connected.S.selected, null);
  connected.openDock(core, 'Contribute', 'core/first');
  assert.match(connected.dock(), /Title of first/);
});
