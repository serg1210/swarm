import test from 'node:test';
import assert from 'node:assert/strict';
import { projectLayers } from '../../../../site/project-list.mjs';

const task = (id, state, extra) => ({ ref: 'app/' + id, title: 'Title of ' + id, state, size: 'S', ...extra });
const mine = task('mine', 'r', { pr: { n: 4 } });
const project = {
  id: 'app', key: 'team/app#app', repo: 'team/app', name: 'App', milestones: [], open: 1, merged: 0, working: 0, review: 1,
  available: true, availabilityKnown: true, tasks: [mine, task('next', 'o')],
};
const panel = (state, options = {}, p = project) =>
  projectLayers(p, { active: 'Contribute', picked: 'app/mine', result: { state, text: 'Status.' }, ...options });
const button = html => /<button\b[^>]*\bid="reset-pick"[^>]*>([^<]*)<\/button>/.exec(html)?.[1];
const over = ['submitted', 'verified', 'merged'];

test('a finished attempt offers another open task', () => {
  for (const state of over) {
    for (const paired of [true, false]) {
      const html = panel(state, { paired });
      assert.match(html, /Title of mine/, state);
      assert.equal(button(html), 'Choose another task', state);
      assert.doesNotMatch(html, /id="work"|id="cmd"/, 'the finished task cannot be started again');
    }
  }
  // The button clears the choice. A connected computer then gets the start button for the open task.
  const next = projectLayers(project, { active: 'Contribute', picked: null, paired: true });
  assert.match(next, /Title of next/);
  assert.match(next, /id="work"/);
});

test('an attempt that may still be running, or was closed, offers no other task', () => {
  for (const state of ['waiting', 'unconfirmed', 'running', 'closed']) assert.equal(button(panel(state, { paired: true })), undefined, state);
});

test('there is no button when nothing else can be started', () => {
  const others = [[mine], [mine, task('busy', 'w'), task('done', 'm'), task('unknown', 'u')], [{ ...mine, state: 'o' }]];
  for (const state of over) {
    for (const tasks of others) assert.equal(button(panel(state, {}, { ...project, tasks })), undefined, state);
    assert.equal(button(panel(state, {}, { ...project, available: false })), undefined, state);
  }
});

test('released and taken tasks keep their current choices', () => {
  const open = { ...project, tasks: [task('mine', 'o'), task('next', 'o')] };
  const stopped = panel('stopped', { paired: true }, open);
  assert.match(stopped, /id="work"/);
  assert.equal(button(stopped), 'Use any open task');
  assert.equal(button(projectLayers(project, { active: 'Contribute', picked: 'app/mine' })), 'Use any open task');
});
