import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { projectHtml } from '../../../../src/project-app.mjs';

const settle = () => new Promise((resolve) => setImmediate(resolve));
const board = (running) => ({
  repo: 'acme/app', project: 'core', name: 'Core', at: '2026-12-10T12:00:00Z', boardAvailable: true, milestone: null,
  tasks: [{ ref: 'core/a', title: 'A', outcome: '', state: 'working', mine: true }],
  focus: 'core/a', running, submitted: !running, stage: 2, status: running ? 'Writing changes' : 'Submitted', refresh: { job: 'donate-1' },
});

/** The page's own script in a page with no layout, a clock the test moves, and a host the test plays. */
function open(snapshot = null) {
  const element = () => ({
    dataset: {}, style: { setProperty() {} }, hidden: false, disabled: false, textContent: '', className: '',
    setAttribute() {}, focus() {}, append() {}, replaceChildren() {}, getBoundingClientRect: () => ({ height: 1 }),
  });
  const elements = new Map();
  const document = {
    body: element(), documentElement: element(), createElement: element,
    getElementById: (id) => elements.get(id) || elements.set(id, element()).get(id),
  };
  let now = 0, serial = 0, listener;
  const timers = new Map();
  const updates = [];
  const parent = { postMessage(message) {
    if (message.method === 'tools/call') updates.push(message);
    else if (message.method === 'ui/initialize') queueMicrotask(() => deliver({ id: message.id, result: {} }));
  } };
  const deliver = (data) => listener?.({ source: parent, data: { jsonrpc: '2.0', ...data } });
  const context = {
    document, matchMedia: () => ({ matches: false }), ResizeObserver: class { observe() {} disconnect() {} },
    setTimeout: (fn, ms = 0) => (timers.set(++serial, { fn, at: now + ms }), serial),
    clearTimeout: (id) => timers.delete(id),
  };
  context.window = { parent, addEventListener: (type, fn) => { if (type === 'message') listener = fn; } };
  vm.runInNewContext(/<script>([\s\S]*)<\/script>/.exec(projectHtml(snapshot))[1], context);
  return {
    updates, deliver, el: document.getElementById,
    show: (data) => deliver({ method: 'ui/notifications/tool-result', params: { structuredContent: data } }),
    async answer(reply) { deliver({ id: updates.at(-1).id, ...reply }); await settle(); },
    async wait(seconds) {
      for (const end = now + seconds * 1000; now < end; ) {
        now += 1000;
        for (const [id, timer] of [...timers]) if (timer.at <= now && timers.delete(id)) timer.fn();
        await settle();
      }
    },
  };
}
const failed = { result: { isError: true, content: [{ type: 'text', text: 'Error: offline' }] } };

test('a failed update is tried again until the run is seen to finish', async () => {
  const page = open();
  await settle();
  page.show(board(true));
  await page.wait(15);
  assert.equal(page.updates.length, 1, 'first automatic update');
  await page.answer(failed);
  assert.match(page.el('stamp').textContent, /Refresh unavailable/);
  await page.wait(14);
  assert.equal(page.updates.length, 1, 'not sooner than usual');
  await page.wait(2);
  assert.equal(page.updates.length, 2, 'the board stopped asking after one failed update');
  await page.answer({ error: { code: -32603, message: 'busy' } });
  await page.wait(16);
  assert.equal(page.updates.length, 3, 'and after a second one');
  await page.answer({ result: { structuredContent: board(false) } });
  assert.equal(page.el('status').textContent, 'Submitted');
  assert.doesNotMatch(page.el('stamp').textContent, /Refresh unavailable/);
  await page.wait(120);
  assert.equal(page.updates.length, 3, 'a finished run is not polled');
});

test('a request nobody answers is also tried again, one at a time', async () => {
  const page = open();
  await settle();
  page.show(board(true));
  await page.wait(40);
  assert.equal(page.updates.length, 1, 'one request at a time');
  await page.wait(25);
  assert.equal(page.updates.length, 2);
});

test('no automatic updates for a finished run, a closed board or a saved snapshot', async () => {
  const finished = open();
  await settle();
  finished.show(board(false));
  await finished.wait(60);
  assert.equal(finished.updates.length, 0);
  finished.el('refresh').onclick();
  assert.equal(finished.updates.length, 1, 'the button still works');
  await finished.answer(failed);
  await finished.wait(60);
  assert.equal(finished.updates.length, 1);

  const closed = open();
  await settle();
  closed.show(board(true));
  await closed.wait(15);
  closed.deliver({ id: 'x', method: 'ui/resource-teardown' });
  await closed.answer(failed);
  await closed.wait(60);
  assert.equal(closed.updates.length, 1);

  const saved = open(board(true));
  await saved.wait(60);
  assert.equal(saved.updates.length, 0);
});

test('successful updates keep their pace', async () => {
  const page = open();
  await settle();
  page.show(board(true));
  for (let n = 1; n <= 3; n++) {
    await page.wait(15);
    assert.equal(page.updates.length, n);
    assert.equal(page.updates[n - 1].params.name, 'swarm_project');
    await page.answer({ result: { structuredContent: board(true) } });
  }
});
