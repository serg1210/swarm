import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { projectHtml } from '../../../../src/project-app.mjs';

const vision = 'Anyone can explore a city that volunteers built.';
const board = (extra = {}) => ({
  repo: 'acme/city', project: 'city', name: 'Open City', vision, at: '2026-12-10T12:00:00Z', boardAvailable: true, milestone: null,
  tasks: [{ ref: 'city/a', title: 'Light the lamps', outcome: '', state: 'open' }], focus: 'city/a', ...extra,
});

/** Runs the page's own script with a minimal page and a host the test plays. */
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
  let listener;
  const parent = { postMessage() {} };
  const context = { document, matchMedia: () => ({ matches: false }), ResizeObserver: class { observe() {} disconnect() {} }, setTimeout: () => 0, clearTimeout() {} };
  context.window = { parent, addEventListener: (type, fn) => { if (type === 'message') listener = fn; } };
  vm.runInNewContext(/<script>([\s\S]*)<\/script>/.exec(projectHtml(snapshot))[1], context);
  return { el: document.getElementById, show: (data) => listener({ source: parent, data: { jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: { structuredContent: data } } }) };
}
const seen = (page) => (page.el('vision').hidden ? '' : page.el('vision').textContent.trim());

test('the header has a place for the vision, below the name', () => {
  const header = /<header>[\s\S]*<\/header>/.exec(projectHtml())[0];
  assert.match(header, /id="vision"/, 'the board has nowhere to show the vision');
  assert.ok(header.indexOf('id="name"') < header.indexOf('id="vision"'));
});

test('a live board and a saved snapshot both show it', () => {
  const page = open();
  page.show(board());
  assert.equal(seen(page), vision);
  assert.equal(page.el('name').textContent, 'Open City');
  assert.equal(seen(open(board())), vision);
});

test('it follows updates and leaves no empty line', () => {
  const page = open();
  page.show(board());
  page.show(board({ vision: 'A new direction.' }));
  assert.equal(seen(page), 'A new direction.');
  for (const none of [undefined, null, '', '  ']) {
    page.show(board({ vision: none }));
    assert.equal(page.el('vision').hidden, true, JSON.stringify(none));
    page.show(board());
    assert.equal(seen(page), vision);
  }
});

test('repository text stays text', () => {
  const html = '<img src=x onerror=alert(1)></script><script>throw Error(42)</script>';
  const page = open(board({ vision: html }));
  assert.equal(seen(page), html);
  assert.equal(projectHtml(board({ vision: html })).match(/<script>/g).length, 1);
  assert.doesNotMatch(projectHtml(), /innerHTML/);
});
