import test from 'node:test';
import assert from 'node:assert/strict';
import { starterCandidates } from '../src/starter-replenish.mjs';

const issue = (number, title, extra = {}) => ({
  number, title, state: 'open', locked: false, assignees: [], labels: [{ name: 'help wanted' }], ...extra,
});

test('pilot reports and project proposals are skipped in any case, with or without leading whitespace', () => {
  const titles = ['[pilot] first task', '[PILOT]', ' \t[Pilot] report', '[project] a/b', '[Project] a/b', '\n [PROJECT]a/b', ' [Swarm] core/a'];
  for (const title of titles) assert.deepEqual(starterCandidates([issue(1, title)], [], 1), [], JSON.stringify(title));
});

test('issues that only mention these words are kept', () => {
  const titles = ['Improve [pilot] documentation', 'Fix: [project] link is broken', 'Pilot guide has a typo',
    'project page is slow', '[pilots] list is empty', '[project page] fix the header'];
  const rows = titles.map((title, i) => issue(i + 1, title));
  assert.deepEqual(starterCandidates(rows, [], 10), [1, 2, 3, 4, 5, 6]);
});

test('skipped titles do not use up the limit and the other filters still apply', () => {
  const rows = [
    issue(1, '[pilot] report'),
    issue(2, '[project] a/b'),
    issue(3, 'Assigned', { assignees: [{ login: 'sam' }] }),
    issue(4, 'Closed', { state: 'closed' }),
    issue(5, 'Already a task'),
    issue(6, 'Duplicate', { labels: [{ name: 'help wanted' }, { name: 'duplicate' }] }),
    issue(7, 'No starter label', { labels: [] }),
    issue(8, 'Fix an onboarding link'),
    issue(9, 'Test the timer'),
    issue(10, 'Beyond the limit'),
  ];
  assert.deepEqual(starterCandidates(rows, [5], 2), [8, 9]);
});
