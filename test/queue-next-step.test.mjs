import test from 'node:test';
import assert from 'node:assert/strict';
import { projectLayers } from '../site/project-list.mjs';

const project = (tasks) => ({ id: 'core', name: 'Demo', vision: 'Demo', tasks, milestones: [], current: null, merged: 0, review: 0, open: 0, working: 0 });
const contribute = (tasks, picked = null) => {
  const html = projectLayers(project(tasks), { picked });
  // The start block ends where the progress strip begins.
  return html.split('<div class="progress">')[0];
};
const review = (n) => ({ ref: 'core/t' + n, title: 'Review', state: 'r', pr: { n, url: 'https://evil.example/' + n } });

test('the next-step link uses only a positive whole PR number, never the board URL', () => {
  const html = contribute([review('7'), review(1.5), review(Number.MAX_SAFE_INTEGER + 2), review(12)]);
  assert.match(html, /<a href="https:\/\/github\.com\/serg1210\/swarm\/pull\/12">Read pull request #12<\/a>/);
  assert.doesNotMatch(html, /evil\.example|pull request #7|#1\.5/);
});

test('a picked task that closed keeps its reset button and does not get the next-step link', () => {
  const html = contribute([review(12)], 'core/gone');
  assert.match(html, /This task is no longer open\./);
  assert.match(html, /id="reset-pick"/);
  assert.doesNotMatch(html, /Read pull request/);
});

test('the next steps never start an agent', () => {
  assert.match(contribute([]), /No tasks yet\.<\/p><p class="links"><button type="button" class="link" data-action="suggest" data-pid="core">Suggest a task<\/button>/);
  for (const tasks of [[review(12)], []]) assert.doesNotMatch(contribute(tasks), /id="work"|id="cmd"|claude plugin install/);
});
