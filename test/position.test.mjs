import test from 'node:test';
import assert from 'node:assert/strict';
import { followTip } from '../site/position.mjs';

const settle = () => new Promise(resolve => setImmediate(resolve));
function fixture() {
  const listeners = new Map();
  const defaultView = {
    addEventListener: (key, fn) => listeners.set(key, fn),
    removeEventListener: (key, fn) => { if (listeners.get(key) === fn) listeners.delete(key); },
  };
  const ownerDocument = { defaultView, documentElement: { clientWidth: 390, clientHeight: 844 } };
  const tip = { ownerDocument, style: {}, dataset: {}, offsetWidth: 320, offsetHeight: 240 };
  const paper = { style: {} };
  const rect = { left: 358, top: 790, right: 388, bottom: 820, width: 30 };
  const anchor = { isConnected: true, getBoundingClientRect: () => rect };
  const state = { stopped: 0, dismissed: 0, calls: [] };
  const ui = {
    autoUpdate(a, t, update) {
      state.update = update;
      update();
      return () => state.stopped++;
    },
    computePosition(a, t, options) {
      const pending = {};
      pending.promise = new Promise((resolve, reject) => Object.assign(pending, { resolve, reject }));
      state.calls.push({ ...pending, ...options });
      return pending.promise;
    },
    flip: () => 'flip', shift: () => 'shift', size: opts => opts, hide: () => 'hide',
  };
  const start = (load = async () => ui) => followTip(anchor, tip, paper, () => state.dismissed++, load);
  return { tip, paper, rect, state, listeners, start, ui };
}

test('fallback positions immediately, tracks scroll and cleans up when the anchor leaves the screen', async () => {
  const { start, tip, listeners, state, rect } = fixture();
  const stop = start(async () => { throw Error('missing asset'); });
  await settle();
  assert.equal(tip.dataset.positioner, 'fallback');
  assert.deepEqual(tip.style, { left: '58px', top: '550px' });
  Object.assign(rect, { top: 10, bottom: 40, left: 3, right: 33 });
  listeners.get('scroll')();
  assert.deepEqual(tip.style, { left: '12px', top: '40px' });
  rect.right = -1;
  listeners.get('resize')();
  stop();
  assert.equal(listeners.size, 0);
  assert.equal(state.dismissed, 1);
});

test('Floating UI ignores stale results and height writes, handles clipping and releases observers', async () => {
  const { state, start, tip, paper, listeners } = fixture();
  const stop = start();
  await settle();
  assert.equal(listeners.size, 0);
  state.update();
  await settle();
  const [old, latest] = state.calls;
  assert.equal(latest.strategy, 'fixed');
  latest.middleware[2].apply({ availableHeight: 180 });
  latest.resolve({ x: 14, y: 25, middlewareData: {} });
  await settle();
  old.middleware[2].apply({ availableHeight: 110 });
  old.resolve({ x: 9, y: 4, middlewareData: { hide: { referenceHidden: true } } });
  await settle();
  assert.equal(state.dismissed, 0);
  assert.equal(tip.dataset.positioner, 'floating');
  assert.equal(paper.style.maxHeight, '164px');
  assert.deepEqual(tip.style, { left: '14px', top: '25px' });
  state.update();
  await settle();
  state.calls[2].resolve({ middlewareData: { hide: { referenceHidden: true } } });
  await settle();
  stop();
  assert.equal(state.dismissed, 1);
  assert.equal(state.stopped, 1);
});

test('closing before import or positioning finishes prevents late updates', async () => {
  const { start, state, tip, listeners } = fixture();
  start()();
  await settle();
  assert.equal(state.calls.length, 0);
  assert.equal(listeners.size, 0);
  const stop = start();
  await settle();
  stop();
  state.calls[0].resolve({ x: 1, y: 1, middlewareData: {} });
  await settle();
  assert.equal(state.stopped, 1);
  assert.equal(tip.style.left, '58px');
  assert.equal(tip.dataset.positioner, undefined);
});

test('failed measurement reverts to manual placement without orphaned observers', async () => {
  const { start, state, tip, listeners } = fixture();
  const stop = start();
  await settle();
  state.calls[0].reject(Error('failed'));
  await settle();
  assert.equal(state.stopped, 1);
  assert.equal(tip.dataset.positioner, 'fallback');
  assert.equal(listeners.size, 2);
  stop();
  assert.equal(listeners.size, 0);
});
