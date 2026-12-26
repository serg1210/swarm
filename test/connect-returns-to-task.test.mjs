import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rememberTask, rememberedTask, forgetTask } from '../site/join-resume.mjs';

const HOUR = 3600000, now = Date.UTC(2026, 0, 2);
const chosen = { repo: 'org/app', ref: 'core/a' };
const storage = () => {
  const map = new Map();
  return { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: k => map.delete(k), map };
};

test('the chosen task is kept for 24 hours and holds nothing but its repository and reference', () => {
  const store = storage();
  assert.equal(rememberedTask(store, now), null);
  rememberTask(store, { ...chosen, runner: 'codex', hash: '#device=53001.' + 'b'.repeat(64) }, now);
  assert.deepEqual([...store.map.values()].map(v => JSON.parse(v)), [{ ...chosen, at: now }]);
  assert.deepEqual(rememberedTask(store, now + 24 * HOUR - 1), chosen);
  assert.equal(rememberedTask(store, now + 24 * HOUR), null);
  assert.equal(rememberedTask(store, now - 1), null, 'a time in the future is not trusted');
  rememberTask(store, { ...chosen, ref: 'core/b' }, now);
  assert.equal(rememberedTask(store, now).ref, 'core/b');
  forgetTask(store);
  assert.equal(rememberedTask(store, now), null);
});

test('a damaged value or blocked storage is no task', () => {
  const store = storage();
  rememberTask(store, chosen, now);
  const [key] = store.map.keys();
  for (const value of ['', '{', 'null', '7', '[]', JSON.stringify(chosen),
    ...[{ repo: '<b>/app' }, { repo: ['org/app'] }, { ref: 'core/a&x=1' }, { ref: 7 }, { at: String(now) }]
      .map(bad => JSON.stringify({ ...chosen, at: now, ...bad }))]) {
    store.map.set(key, value);
    assert.equal(rememberedTask(store, now), null, value);
  }
  const blocked = new Proxy({}, { get() { throw new DOMException('Denied', 'SecurityError'); } });
  for (const none of [undefined, blocked]) {
    rememberTask(none, chosen, now);
    forgetTask(none);
    assert.equal(rememberedTask(none, now), null);
  }
});

// The pinned check drives whole tabs. This runs the page's own noteChoice through the redraws between them.
test('the page saves a choice once, so a redraw cannot bring back a started task', () => {
  const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
  const source = /function noteChoice\([\s\S]*?\n  }\n/.exec(html)[0];
  const S = { layer: 'Contribute', pickedRef: 'core/a', offered: null };
  const project = { key: 'org/app#core', repo: 'org/app' }, saved = [];
  let connected = false;
  const noteChoice = new Function('S', 'pairMatches', 'rememberTask', 'taskStore', source + 'return noteChoice;')(
    S, () => connected, (store, task) => saved.push(task.ref), null);
  const redraw = (next = {}) => noteChoice(project, next);

  redraw(null);
  assert.deepEqual(saved, [], 'a task that is not on offer is not saved');
  redraw();
  redraw();
  redraw(null); // availability unknown for a moment
  redraw();
  assert.deepEqual(saved, ['core/a']);
  S.pickedRef = 'core/b';
  redraw();
  S.layer = 'Overview';
  redraw();
  S.layer = 'Contribute';
  redraw();
  assert.deepEqual(saved, ['core/a', 'core/b', 'core/b'], 'showing it again is a new choice');

  connected = true;
  S.pickedRef = 'core/c';
  redraw();
  S.pending = { repo: 'org/app', ref: 'core/c' };
  connected = false; // the pairing ended after its start was delivered
  redraw();
  assert.equal(saved.includes('core/c'), false);
});
