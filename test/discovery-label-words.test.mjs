import test from 'node:test';
import assert from 'node:assert/strict';
import { opportunities } from '../site/discovery.mjs';

const issue = (number, ...labels) => ({ number, state: 'open', locked: false, assignees: [], assignee: null, title: 'Issue ' + number,
  html_url: 'https://github.com/a/b/issues/' + number, labels: labels.map((name) => ({ name })) });
const found = (...issues) => opportunities('a/b', issues, []);
const reasons = (...issues) => found(...issues).map((o) => o.number + ':' + o.reason);

test('hyphens and underscores in a label are read as spaces', () => {
  assert.deepEqual(reasons(issue(1, 'good-first-issue')), ['1:Good first issue']);
  assert.deepEqual(reasons(issue(2, 'Good_First_Issue')), ['2:Good first issue']);
  assert.deepEqual(reasons(issue(3, 'first-timers-only')), ['3:Good first issue']);
  assert.deepEqual(reasons(issue(4, 'help-wanted')), ['4:Help wanted']);
  assert.deepEqual(reasons(issue(5, 'help_wanted')), ['5:Help wanted']);
  assert.deepEqual(reasons(issue(6, 'up-for-grabs')), ['6:Help wanted']);
  assert.deepEqual(reasons(issue(7, 'status: help - wanted')), ['7:Help wanted']);
});

test('issues that are taken or closed to work are left out however the label is written', () => {
  for (const label of ['in-progress', 'in_progress', 'status/in-progress', 'in-review', 'do-not-work', 'won\'t-fix', 'wontfix']) {
    assert.deepEqual(reasons(issue(1, 'good first issue', label)), [], label);
  }
});

test('bug, crash and regression match only as whole words', () => {
  assert.deepEqual(reasons(issue(1, 'debugger')), ['1:Open issue']);
  assert.deepEqual(reasons(issue(2, 'crashlytics')), ['2:Open issue']);
  assert.deepEqual(reasons(issue(3, 'regressions-suite')), ['3:Open issue']);
  for (const label of ['bug', 'type: bug', 'kind/bug', 'bug-report', 'crash', 'app_crash', 'regression']) {
    assert.deepEqual(reasons(issue(4, label)), ['4:Bug report'], label);
  }
});

test('scores, actions and the three-item limit are unchanged', () => {
  const rows = found(issue(1, 'debugger'), issue(2, 'bug'), issue(3, 'help-wanted'), issue(4, 'good-first-issue'),
    issue(5, 'documentation'), issue(6, 'in-progress'));
  assert.deepEqual(rows.map((o) => [o.number, o.reason, o.score]), [[4, 'Good first issue', 10], [3, 'Help wanted', 7], [2, 'Bug report', 2]]);
  assert.match(rows[2].action, /^Reproduce the report\./);
  assert.deepEqual(found(issue(1, 'debugger')).map((o) => [o.score, o.action]),
    [[0, 'Read the discussion, agree on a small change with the maintainer and describe how to test it.']]);
  assert.deepEqual(reasons(issue(7, 'docs')), ['7:Documentation']);
});
