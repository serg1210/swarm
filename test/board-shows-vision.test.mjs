import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { projectHtml } from '../src/project-app.mjs';

const task = { ref: 'city/a', title: 'Light the lamps', outcome: '', state: 'open' };
const board = (vision) => ({
  repo: 'acme/city', project: 'city', name: 'Open City', vision, at: '2026-12-10T12:00:00Z',
  boardAvailable: true, milestone: null, tasks: [task], focus: task.ref,
});

/** A saved snapshot, drawn by the page's own script on a minimal page. */
function saved(snapshot) {
  const element = () => ({ dataset: {}, style: {}, setAttribute() {}, append() {}, replaceChildren() {} });
  const elements = new Map();
  const document = {
    body: element(), documentElement: element(), createElement: element,
    getElementById: (id) => elements.get(id) || elements.set(id, element()).get(id),
  };
  const context = { document, matchMedia: () => ({ matches: false }), clearTimeout() {} };
  vm.runInNewContext(/<script>([\s\S]*)<\/script>/.exec(projectHtml(snapshot))[1], context);
  return document.getElementById;
}

test('the vision is hidden until a board has one', () => {
  assert.match(projectHtml(), /<h1 id="name">[^<]*<\/h1><p id="vision" hidden><\/p><\/header>/);
});

test('a saved snapshot shows a vision and hides a blank one, with the rest of the board', () => {
  for (const [vision, shown] of [['  A city you can walk. ', 'A city you can walk.'], [' \n', ''], [undefined, '']]) {
    const el = saved(board(vision));
    assert.equal(el('vision').textContent, shown);
    assert.equal(el('vision').hidden, !shown);
    assert.equal(el('name').textContent, 'Open City');
    assert.equal(el('title').textContent, task.title);
  }
});

test('the vision stays clear of the drawing wherever the name does', () => {
  const widths = [...projectHtml().matchAll(/([^{}]*header h1[^{}]*)\{max-width:calc\(100% - (\d+)px\)\}/g)];
  assert.deepEqual(widths.map((w) => w[2]), ['150', '98'], 'one width for wide screens, one for narrow');
  for (const [, selectors] of widths) assert.ok(selectors.split(',').includes('header p'), selectors);
});
