import test from 'node:test';
import assert from 'node:assert/strict';
import { projectLayers } from '../../../../site/project-list.mjs';

const project = (tasks) => ({
  id: 'core', name: 'Demo', vision: 'Demo', tasks, milestones: [], current: null,
  merged: tasks.filter((t) => t.state === 'm').length, review: tasks.filter((t) => t.state === 'r').length,
  open: tasks.filter((t) => t.state === 'o').length, working: 0,
});
const contribute = (tasks, picked = null) => projectLayers(project(tasks), { active: 'Contribute', picked });
const review = (n, title = 'Review') => ({ ref: 'core/t' + n, title, state: 'r', pr: { n, who: 'a' } });

test('with every task taken, the Contribute tab points to one pull request to read', () => {
  const html = contribute([{ ...review(3), pr: { n: 'javascript:x' } }, { ...review(-1) }, review(4), review(9)]);
  assert.match(html, /Read pull request #4/);
  assert.match(html, /href="https:\/\/github\.com\/serg1210\/swarm\/pull\/4"/);
  assert.doesNotMatch(html, /pull request #9|pull request #3|javascript:|pull\/-1/i);
  assert.match(html, /small bug, missing test or refactor/);
});

test('with nothing to review, it points to the guide for adding a task', () => {
  for (const tasks of [[], [{ ref: 'core/m', title: 'Done', state: 'm' }], [{ ...review(0) }]]) {
    const html = contribute(tasks);
    assert.match(html, /Add a task/);
    assert.match(html, /href="https:\/\/github\.com\/serg1210\/swarm\/blob\/main\/docs\/ADOPTING\.md"/);
    assert.doesNotMatch(html, /Read pull request/);
  }
});

test('an open task or a picked task keeps its own Contribute view', () => {
  const open = { ref: 'core/free', title: 'Open <b>task</b>', state: 'o' };
  const html = contribute([review(4), open]);
  assert.doesNotMatch(html, /Read pull request|Add a task/);
  assert.match(html, /Open &lt;b&gt;task&lt;\/b&gt;/);
  const gone = contribute([review(4)], 'core/free');
  assert.match(gone, /Your task is no longer open/);
  assert.match(gone, /id="reset-pick"/);
  assert.doesNotMatch(gone, /data-action="contribute"[^>]*>|claude plugin install/);
});
