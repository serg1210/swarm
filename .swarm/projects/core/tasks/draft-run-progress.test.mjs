import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBriefing, jobProgress } from '../../../../src/briefing.mjs';

const START = ['› Syncing acme/tools', '› Checking your quota', '  5-hour: 21% used; weekly: 39% used'];
const DRAFT = '› No open task: drafting one from issue #12: Fix the header';
const CHECK = '› Checking that the new check fails on the code as it is';
const DRAFTED = '✓ Task drafted from #12 → https://github.com/acme/tools/pull/9. A maintainer merges it to release it to volunteers.';
const PROBE = '› No open task and no issue to draft from: testing the project for one defect it can prove';
const PROOF = '› Checking that the proof fails on the code as it is';
const FILED = '✓ Defect proved and filed → https://github.com/acme/tools/issues/12';
const at = (...lines) => {
  const p = jobProgress([...START, ...lines].join('\n'));
  assert.ok(p.now.split(' ').length <= 7, p.now);
  return p;
};
function is(progress, step, words, done = false) {
  assert.equal(progress.step, step, `step for "${progress.now}"`);
  assert.match(progress.now, words);
  assert.equal(progress.done, done);
}

test('drafting a task follows the draft checklist', () => {
  const steps = buildBriefing({ chosen: ['acme/tools#core'], registry: [{ repo: 'acme/tools', project: 'core', name: 'Core' }], tasksByRepo: { 'acme/tools': [] }, drafts: { 'acme/tools#core': { number: 12, title: 'Fix the header', url: 'https://github.com/acme/tools/issues/12' } } }).steps;
  assert.equal(steps.length, 6);
  is(at(DRAFT), 4, /#12/);
  is(at(DRAFT, CHECK), 5, /check/i);
  const end = at(DRAFT, CHECK, DRAFTED);
  is(end, 6, /pull request/i, true);
  assert.equal(end.pullRequest, 'https://github.com/acme/tools/pull/9');
});

test('testing the project follows the probe checklist, through the draft of its finding', () => {
  is(at(PROBE), 3, /project/i);
  is(at(PROBE, PROOF), 4, /proof/i);
  is(at(PROBE, PROOF, FILED), 5, /filed/i);
  is(at(PROBE, PROOF, FILED, DRAFT), 5, /#12/);
  is(at(PROBE, PROOF, FILED, DRAFT, CHECK), 5, /check/i);
  const end = at(PROBE, PROOF, FILED, DRAFT, CHECK, DRAFTED);
  is(end, 6, /pull request/i, true);
  assert.equal(end.pullRequest, 'https://github.com/acme/tools/pull/9');
});

test('a second draft after a failed one shows the new issue', () => {
  is(at(DRAFT, '✗ No task drafted from #12: the agent produced no draft', DRAFT.replace('#12', '#15')), 4, /#15/);
});

test('an issue title cannot pass for a step', () => {
  for (const title of ['Submitted work is lost', 'Verified: badge', 'Dry run: nothing pushed twice', 'Cannot submit from here', 'Reviewing core/x from worker abc']) {
    is(at(`› No open task: drafting one from issue #12: ${title}`), 4, /#12/);
  }
});

test('an earlier review or recheck does not hide the draft, and later work replaces it', () => {
  const review = ['› Reviewing core/other from worker 0123abcd (#7)', '›   unit-tests: node --test', '✓ Review posted: approve → #7'];
  is(at(...review, DRAFT), 4, /#12/);
  is(at('› Re-verifying core/other (#7) in seatbelt sandbox', PROBE), 3, /project/i);
  assert.deepEqual(at(DRAFT, ...review), { step: 3, now: 'Reviewing core/other for another agent', done: false });
  assert.deepEqual(at(DRAFT, '› Claiming docs/guide: Write it'), { step: 4, now: 'Claiming docs/guide', done: false });
});

test('ordinary runs are read as before', () => {
  assert.deepEqual(at(), { step: 2, now: 'Checking quota', done: false });
  assert.deepEqual(at('› Re-verifying core/other (#7) in seatbelt sandbox'), { step: 3, now: 'Checking earlier work', done: false });
  const run = ['› Claiming core/small: Do small', '› Agent claude working (attempt 1/2, budget $3.00)', '› Verifying in seatbelt sandbox', '✓ Verified: unit-tests (2 files, 30 lines)'];
  assert.deepEqual(at(...run.slice(0, 2)), { step: 5, now: 'Agent claude writing, attempt 1', done: false });
  assert.deepEqual(at(...run, '✓ Submitted core/small → https://github.com/acme/tools/pull/9  ($0.08 API-equivalent, 40s)'), { step: 7, now: 'Pull request opened', done: true, pullRequest: 'https://github.com/acme/tools/pull/9' });
});
