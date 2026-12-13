import test from 'node:test';
import assert from 'node:assert/strict';
import { recommendedRef, setupTour } from '../site/tour.mjs';
import { selectedTask } from '../site/cards.mjs';

test('Contribute follows the same project’s preview, keeping previous and stale choices', () => {
  const id = 'org/repo#core';
  const preview = { repo: 'org/repo', preview: 'core/second' };
  assert.equal(recommendedRef(id, {}, preview), 'core/second');
  assert.equal(recommendedRef('other/repo#core', {}, preview), null);
  assert.equal(recommendedRef('org/repo#gtm', {}, preview), null);
  assert.equal(recommendedRef(id, { selected: id, pickedRef: 'core/manual' }, preview), 'core/manual');
  const taken = recommendedRef(id, {}, preview, { repo: 'org/repo', ref: 'core/taken' });
  assert.equal(taken, 'core/taken');
  assert.equal(selectedTask({ id: 'core', tasks: [{ state: 'o', ref: preview.preview }] }, taken), null);
});

function fixture(load) {
  const button = {
    addEventListener(event, callback) { this[event] = callback; },
    focus() { this.focused = true; },
  };
  const status = {};
  const active = setupTour({ getElementById(id) { return id === 'tour' ? button : status; } }, load);
  return { button, status, active };
}

test('tour is optional, loads once and restores focus on close', async () => {
  let loads = 0, runs = 0, options;
  const { button, active } = fixture(async () => {
    loads++;
    return opts => ({ drive() { options = opts; runs++; } });
  });
  assert.equal(loads, 0);
  await Promise.all([button.click(), button.click()]);
  assert.equal(runs, 1);
  assert.deepEqual(options.steps.map(s => s.element), ['#rows', '#first-task', '#signals > summary']);
  assert.ok(active() && options.allowClose && options.disableActiveInteraction);
  options.onDestroyed();
  assert.ok(button.focused && !active());
  await button.click();
  assert.equal(loads, 1);
  assert.equal(runs, 2);
});

test('failed vendor load keeps the board usable and offers a retry', async () => {
  const { button, status, active } = fixture(async () => { throw Error('asset unavailable'); });
  await button.click();
  assert.match(status.textContent, /Contribute/);
  assert.ok(!button.disabled && !active());
});
