import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBriefing } from '../../../../src/briefing.mjs';

const id = 'org/app#app';
const task = (name, extra = {}) => ({ project: 'app', projectName: 'App', projectDescription: 'Demo', ref: `app/${name}`, title: name, size: 'S', state: 'open', outcome: null, feature: null, ...extra });
const brief = (rows, current) => buildBriefing({
  decision: { go: true }, chosen: [id], tasksByRepo: { 'org/app': rows }, now: new Date('2026-12-10T12:00:00Z'),
  ...(current && { boostInputs: { [id]: { milestone: 'v2', tasks: current.map((n) => ({ ref: `app/${n}`, size: 'S', state: 'open' })), history: [], usdPerUnit: null } } }),
});

test('of equal tasks, the one in the current milestone is named first', () => {
  const b = brief([task('alpha'), task('beta'), task('zulu')], ['zulu']);
  assert.equal(b.next.task, 'app/zulu', 'the briefing must name the milestone task');
  assert.ok(b.steps.includes('Claim task: zulu'));
  assert.deepEqual(b.projects[0].examples, ['zulu', 'alpha', 'beta']);
  assert.equal(b.projects[0].openTasks, 3);
});

test('a medium milestone task outweighs a small one outside, as it does in a run', () => {
  assert.equal(brief([task('alpha'), task('zulu', { size: 'M' })], ['zulu']).next.task, 'app/zulu');
});

test('a feature well under way still outweighs the milestone, as it does in a run', () => {
  const moving = ['a', 'b', 'c', 'd'].map((n) => task(`done-${n}`, { state: 'done', feature: 'Search' }));
  const rows = [...moving, task('alpha', { feature: 'Search' }), task('zulu')];
  assert.equal(brief(rows, ['zulu']).next.task, 'app/alpha'); // 1 + 2 * 4 = 9 against 3
});

test('without a current milestone, momentum, then size, then name decide', () => {
  assert.equal(brief([task('zulu'), task('alpha')]).next.task, 'app/alpha');
  assert.equal(brief([task('alpha', { size: 'L' }), task('zulu')]).next.task, 'app/zulu');
  assert.equal(brief([task('done', { state: 'done', feature: 'Search' }), task('alpha'), task('zulu', { feature: 'Search' })]).next.task, 'app/zulu');
});

test('a milestone task that is not open is never offered', () => {
  const b = brief([task('alpha'), task('zulu', { state: 'claimed' })], ['zulu']);
  assert.equal(b.next.task, 'app/alpha');
  assert.equal(b.projects[0].openTasks, 1);
});
