import test from 'node:test';
import assert from 'node:assert/strict';
import { opportunities } from '../../../../site/discovery.mjs';

const issue = (number, label) => ({ number, state: 'open', locked: false, assignees: [], assignee: null, title: 'Issue ' + number,
  html_url: 'https://github.com/a/b/issues/' + number, labels: [{ name: label }] });
const reasons = (...issues) => opportunities('a/b', issues, []).map((o) => o.number + ':' + o.reason);

test('hyphenated labels are read as words', () => {
  assert.deepEqual(reasons(issue(1, 'good-first-issue')), ['1:Good first issue']);
  assert.deepEqual(reasons(issue(2, 'help_wanted')), ['2:Help wanted']);
  assert.deepEqual(reasons(issue(3, 'in-progress')), []);
});

test('bug matches only as a word', () => {
  assert.deepEqual(reasons(issue(4, 'debugger')), ['4:Open issue']);
  assert.deepEqual(reasons(issue(5, 'type: bug')), ['5:Bug report']);
  assert.deepEqual(reasons(issue(6, 'good first issue'), issue(7, 'bug')), ['6:Good first issue', '7:Bug report']);
});
