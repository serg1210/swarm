import test from 'node:test';
import assert from 'node:assert/strict';
import { recommendedRef, setupTour } from '../site/tour.mjs';
import { taskSummary } from '../site/first.mjs';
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
  const status = {}, activity = { open: false }, starts = [];
  const contribute = { closest: () => null };
  const elements = {
    tour: button, 'tour-status': status, signals: activity,
    'ask-ai': { dataset: { repo: 'org/repo', preview: 'core/second' } },
    'row-org/repo#core': { querySelector: () => contribute },
  };
  const active = setupTour({ getElementById: id => elements[id] }, {
    load, prepare() {}, start: (...args) => starts.push(args),
  });
  return { button, status, active, activity, contribute, starts, elements };
}

test('tour is optional, loads once and restores focus on close', async () => {
  let loads = 0, runs = 0, options;
  const { button, active, contribute, activity, starts } = fixture(async () => {
    loads++;
    return opts => ({ drive() { options = opts; runs++; } });
  });
  assert.equal(loads, 0);
  await Promise.all([button.click(), button.click()]);
  assert.equal(runs, 1);
  assert.equal(options.steps[0].element(), contribute);
  assert.deepEqual(options.steps.slice(1).map(s => s.element), ['#first-task', '#signals']);
  assert.ok(active() && options.allowClose && !options.disableActiveInteraction);
  options.steps[2].onHighlightStarted();
  assert.equal(activity.open, true);
  options.onDestroyed();
  assert.equal(activity.open, false);
  assert.deepEqual(starts, []);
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

test('tour ends on the exact task, never a replacement or an unavailable task', async () => {
  for (const state of ['open', 'taken', 'different', 'unavailable']) {
    let opts;
    const { button, starts, status, elements } = fixture(async () => config => ({
      drive() { opts = config; }, destroy: config.onDestroyed,
    }));
    if (state === 'unavailable') delete elements['ask-ai'];
    await button.click();
    if (state === 'unavailable') {
      assert.equal(opts, undefined);
      assert.match(status.textContent, /No task/);
      continue;
    }
    if (state === 'taken') delete elements['ask-ai'];
    if (state === 'different') elements['ask-ai'].dataset.repo = 'elsewhere/repo';
    assert.equal(opts.doneBtnText, 'Start my first contribution');
    opts.onDoneClick();
    assert.deepEqual(starts, state === 'open' ? [['org/repo#core', 'core/second']] : []);
    if (state !== 'open') assert.match(status.textContent, /no longer available/);
  }
});

test('short task wording belongs only to the corresponding Swarm task', () => {
  const task = { ref: 'core/stage-and-demo', outcome: 'Original project wording' };
  assert.equal(taskSummary('serg1210/swarm', task), 'Show each release’s stage and where to try it');
  assert.equal(taskSummary('someone/repo', task), task.outcome);
  assert.equal(taskSummary('serg1210/swarm', { ...task, ref: 'core/new' }), task.outcome);
});
