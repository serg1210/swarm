import test from 'node:test';
import assert from 'node:assert/strict';
import { starterCandidates } from '../src/starter-replenish.mjs';

const issue = (number, ...labels) => ({
  number, title: 'Improve help', state: 'open', locked: false, assignees: [],
  labels: labels.map(name => ({ name })),
});

test('triage labels exclude issues with starter labels regardless of case or surrounding whitespace', () => {
  const rows = [
    issue(1, 'help wanted', ' DuPliCate '),
    issue(2, '\tINVALID', 'help wanted'),
    issue(3, 'good first issue', 'WontFix\n'),
    issue(4, ' HELP WANTED ', 'duplicate report'),
    issue(5, ' Good First Issue '),
  ];
  assert.deepEqual(starterCandidates(rows, [], 2), [4, 5]);
});

test('skipped issues and repeated issue numbers do not fill the candidate limit', () => {
  const first = issue(8, 'help wanted');
  const rows = [
    issue(11, 'help wanted', 'duplicate'),
    first,
    first,
    issue(4, 'good first issue'),
    issue(2, 'help wanted'),
    issue(3, 'help wanted'),
  ];
  assert.deepEqual(starterCandidates(rows, [4], 2), [8, 2]);
});
