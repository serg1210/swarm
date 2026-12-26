import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { projectHtml } from '../src/project-app.mjs';

const settle = () => new Promise((resolve) => setImmediate(resolve));
const board = (running) => ({
  repo: 'acme/app', project: 'core', name: 'Core', at: '2026-12-10T12:00:00Z', boardAvailable: true, milestone: null,
  tasks: [{ ref: 'core/a', title: 'A', outcome: '', state: 'working', mine: true }],
  focus: 'core/a', running, submitted: !running, stage: 2, status: '', refresh: { job: 'donate-1' },
});

/** Runs the page's script against a stub page and host, with its timers listed for the test to fire. */
async function open() {
  const element = () => ({
    dataset: {}, style: { setProperty() {} }, setAttribute() {}, focus() {}, append() {}, replaceChildren() {},
    getBoundingClientRect: () => ({ height: 1 }),
  });
  const elements = new Map();
  const document = {
    body: element(), documentElement: element(), createElement: element,
    getElementById: (id) => elements.get(id) || elements.set(id, element()).get(id),
  };
  let serial = 0, listener;
  const timers = new Map(), updates = [];
  const parent = { postMessage: (message) => { if (message.method === 'tools/call') updates.push(message); } };
  const deliver = (data) => listener({ source: parent, data: { jsonrpc: '2.0', ...data } });
  vm.runInNewContext(/<script>([\s\S]*)<\/script>/.exec(projectHtml())[1], {
    document, matchMedia: () => ({ matches: false }), ResizeObserver: class { observe() {} disconnect() {} },
    setTimeout: (fn, ms) => (timers.set(++serial, { fn, ms }), serial),
    clearTimeout: (id) => timers.delete(id),
    window: { parent, addEventListener: (type, fn) => { listener = fn; } },
  });
  deliver({ id: 1, result: {} });
  await settle();
  return {
    updates, deliver, stamp: () => document.getElementById('stamp').textContent,
    press: () => document.getElementById('refresh').onclick(),
    show: (data) => deliver({ method: 'ui/notifications/tool-result', params: { structuredContent: data } }),
    waiting: (ms) => [...timers.values()].filter((timer) => timer.ms === ms).length,
    async fire(ms) {
      const [id, timer] = [...timers].find(([, each]) => each.ms === ms);
      timers.delete(id);
      timer.fn();
      await settle();
    },
    async answer(reply) { deliver({ id: updates.at(-1).id, ...reply }); await settle(); },
  };
}
const failures = {
  'a tool error': { result: { isError: true, content: [] } },
  'a host error': { error: { code: -32603, message: 'busy' } },
  'a reply without a board': { result: { content: [] } },
};

for (const [name, reply] of Object.entries(failures)) test(`${name} schedules one more update for a running board`, async () => {
  const page = await open();
  page.show(board(true));
  await page.fire(15000);
  assert.equal(page.waiting(15000), 0, 'no second timer while a request is open');
  await page.answer(reply);
  assert.match(page.stamp(), /Refresh unavailable/);
  assert.equal(page.waiting(15000), 1);
  await page.fire(15000);
  assert.equal(page.updates.length, 2);
  assert.match(page.stamp(), /Refresh unavailable/, 'the message stays while the retry is open');
  await page.answer({ result: { structuredContent: board(true) } });
  assert.match(page.stamp(), /Board updated/);
  assert.equal(page.waiting(15000), 1);
});

test('an update nobody answers is scheduled again after it times out', async () => {
  const page = await open();
  page.show(board(true));
  await page.fire(15000);
  await page.fire(30000);
  assert.match(page.stamp(), /Refresh unavailable/);
  assert.equal(page.waiting(15000), 1);
});

test('a board delivered during a request that then fails leaves one timer', async () => {
  const page = await open();
  page.show(board(true));
  await page.fire(15000);
  page.show(board(true));
  await page.answer(failures['a tool error']);
  assert.equal(page.waiting(15000), 1);
});

test('a run seen to finish during a failing request is not followed', async () => {
  const page = await open();
  page.show(board(true));
  await page.fire(15000);
  page.show(board(false));
  await page.answer(failures['a tool error']);
  assert.equal(page.waiting(15000), 0);
});

test('a failed press of Refresh on a finished run schedules nothing', async () => {
  const page = await open();
  page.show(board(false));
  page.press();
  assert.equal(page.updates.length, 1);
  await page.answer(failures['a tool error']);
  assert.equal(page.waiting(15000), 0);
});

test('a request that fails after the board closes schedules nothing', async () => {
  const page = await open();
  page.show(board(true));
  await page.fire(15000);
  page.deliver({ id: 'x', method: 'ui/resource-teardown' });
  await page.fire(30000);
  assert.equal(page.waiting(15000), 0);
});
