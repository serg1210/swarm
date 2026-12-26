import test from 'node:test';
import assert from 'node:assert/strict';
import { projectLayers } from '../site/project-list.mjs';
import { renderFirst } from '../src/first.mjs';

test('the start block, its button and the terminal preview name a task by its title', () => {
  const task = { ref: 'core/join-same-second', title: 'Keep submitted changes visible after a refresh',
    outcome: 'A contributor sees the same result after a refresh', size: 'S', state: 'o' };
  const project = { id: 'core', name: 'Swarm', repo: 'serg1210/swarm', tasks: [task] };
  for (const paired of [false, true]) {
    const page = projectLayers(project, { paired });
    assert.match(page, /<h2 class="task-title"[^>]*>Keep submitted changes visible after a refresh<\/h2>\s*<p class="outcome">A contributor sees the same result after a refresh<\/p>/);
    assert.equal(page.includes('aria-label="Contribute to Swarm with Claude Code: Keep submitted changes visible after a refresh"'), paired);
    // One filled button: the command to connect, or the start once the computer is connected.
    assert.equal(page.match(/class="btn primary"/g).length, 1);
  }
  const terminal = renderFirst({ repo: project.repo, task: task.ref, size: 'S', title: task.title, outcome: task.outcome,
    paths: [], checks: [], publication: '', start: '' }).split('\n');
  assert.equal(terminal[3], task.title);
});
