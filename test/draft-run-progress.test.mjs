import test from 'node:test';
import assert from 'node:assert/strict';
import { jobProgress } from '../src/briefing.mjs';

const START = ['› Syncing acme/tools', '› Checking your quota'];
const DRAFT = '› No open task: drafting one from issue #12: Fix the header';
const CHECK = '› Checking that the new check fails on the code as it is';
const DRAFTED = '✓ Task drafted from #12 → https://github.com/acme/tools/pull/9. A maintainer merges it to release it to volunteers.';
const PROBE = '› No open task and no issue to draft from: testing the project for one defect it can prove';
const PROOF = '› Checking that the proof fails on the code as it is';
const FILED = '✓ Defect proved and filed → https://github.com/acme/tools/issues/12';
const at = (...lines) => jobProgress([...START, ...lines].join('\n'));

test('each line of a drafting run moves the checklist on', () => {
  assert.deepEqual(at(DRAFT), { step: 4, now: 'Drafting a task from issue #12', done: false });
  assert.deepEqual(at(DRAFT, CHECK), { step: 5, now: 'Running the new check on current code', done: false });
  assert.deepEqual(at(DRAFT, CHECK, DRAFTED), { step: 6, now: 'Task pull request opened', done: true, pullRequest: 'https://github.com/acme/tools/pull/9' });
});

test('each line of a testing run moves the checklist on, and its draft never moves it back', () => {
  assert.deepEqual(at(PROBE), { step: 3, now: 'Testing the project for a defect', done: false });
  assert.deepEqual(at(PROBE, PROOF), { step: 4, now: 'Running the proof on current code', done: false });
  assert.deepEqual(at(PROBE, PROOF, FILED), { step: 5, now: 'Defect filed, drafting its task next', done: false });
  assert.deepEqual(at(PROBE, PROOF, FILED, DRAFT), { step: 5, now: 'Drafting a task from issue #12', done: false });
  // Another project's issue, drafted later in the same run, follows its own checklist.
  assert.equal(at(PROBE, PROOF, FILED, DRAFT, CHECK, DRAFTED, DRAFT.replace('#12', '#30')).step, 4);
});

test('a problem belongs to the attempt it was reported in', () => {
  const failed = '✗ No task drafted from #12: the agent produced no draft';
  assert.match(at(DRAFT, failed).problem, /^No task drafted from #12/);
  assert.equal(at(DRAFT, failed, DRAFT.replace('#12', '#15')).problem, undefined);
  assert.equal(at(DRAFT, failed, PROBE).problem, undefined);
  assert.equal(at('› Reviewing core/other from worker 0123abcd (#7)', '✗ Review posted: reject → #7', DRAFT).problem, undefined);
});

test('an issue title that quotes the log does not change the step', () => {
  const quoted = (title) => `› No open task: drafting one from issue #12: ${title}`;
  for (const title of ['Claiming core/x: stuck', 'Reviewing core/x from worker abc', 'Task drafted from #3 → https://github.com/a/b/pull/3.', 'Defect proved and filed → https://github.com/a/b/issues/12']) {
    assert.deepEqual(at(quoted(title)), { step: 4, now: 'Drafting a task from issue #12', done: false }, title);
    assert.equal(at(quoted(title), CHECK).step, 5, title);
  }
});

test('a draft after a finished task replaces it, and moving to another project replaces the draft', () => {
  const task = ['› Claiming core/small: Do small', '✓ Submitted core/small → https://github.com/acme/tools/pull/8  ($0.08 API-equivalent, 40s)'];
  assert.equal(at(...task, DRAFT).step, 4);
  assert.deepEqual(at(DRAFT, CHECK, '› Syncing other/lib'), { step: 1, now: 'Syncing the project', done: false });
});
