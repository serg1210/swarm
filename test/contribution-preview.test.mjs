import test from 'node:test';
import assert from 'node:assert/strict';
import { firstCard, recommendedRef } from '../site/first.mjs';
import { projectLayers } from '../site/project-list.mjs';
import { renderFirst } from '../src/first.mjs';
import { selectedTask } from '../site/cards.mjs';

test('Contribute follows the same project’s preview, keeping previous and stale choices', () => {
  const id = 'org/repo#core';
  const preview = { repo: 'org/repo', preview: 'core/second' };
  assert.equal(recommendedRef(id, {}, preview), 'core/second');
  assert.equal(recommendedRef('other/repo#core', {}, preview), null);
  assert.equal(recommendedRef('org/repo#gtm', {}, preview), null);
  assert.equal(recommendedRef(id, { selected: id, pickedRef: 'core/manual' }, preview), 'core/manual');
  const taken = recommendedRef(id, {}, preview, { repo: 'org/repo', ref: 'core/taken' });
  assert.equal(taken, 'core/taken');
  assert.equal(selectedTask({ id: 'core', tasks: [{ state: 'o', ref: preview.preview }] }, taken), null);
});

test('the preview, panel, start button and terminal preview name a task by its title', () => {
  const task = { ref: 'core/join-same-second', title: 'Keep submitted changes visible after a refresh',
    outcome: 'A contributor sees the same result after a refresh', size: 'S', state: 'o' };
  const project = { id: 'core', name: 'Swarm', repo: 'serg1210/swarm', tasks: [task] };
  assert.match(firstCard([project]), /<h2>Keep submitted changes visible after a refresh<\/h2>/);
  const panel = projectLayers(project, { active: 'Contribute', paired: true });
  assert.match(panel, /class="next-task">Keep submitted changes visible after a refresh</);
  assert.match(panel, /aria-label="Agree and start this task: Keep submitted changes visible after a refresh"/);
  assert.match(firstCard([project]), /refresh<\/h2>\n\s*<p>A contributor sees the same result after a refresh<\/p>/);
  assert.match(panel, /refresh<\/p>\n\s*<p class="small">A contributor sees the same result after a refresh<\/p>/);
  const terminal = renderFirst({ repo: project.repo, task: task.ref, size: 'S', title: task.title, outcome: task.outcome,
    paths: [], checks: [], publication: '', start: '' }).split('\n');
  assert.equal(terminal[3], task.title);
});
