import test from 'node:test';
import assert from 'node:assert/strict';
import { renderPilot } from '../src/pilot.mjs';

const site = 'https://serg1210.github.io/swarm/';
const slot = (task) => ({ task, title: 'Fix ' + task, preview: 'npx github:serg1210/swarm first --repo serg1210/swarm --task ' + task });

test('each slot gets its own board link, right under its title and above its preview', () => {
  const tasks = ['core/b', 'core/a'].map(slot);
  const lines = renderPilot({ repo: 'serg1210/swarm', tasks, shortage: 3 }).split('\n');
  for (const t of tasks) {
    const title = lines.findIndex((l) => l.endsWith('Fix ' + t.task));
    assert.equal(lines[title + 1], site + '?task=' + t.task);
    assert.equal(lines[title + 2], t.preview);
  }
  assert.deepEqual(lines.filter((l) => l.startsWith(site + '?')), tasks.map((t) => site + '?task=' + t.task));
  assert.equal(lines.filter((l) => l.includes(site + '#help')).length, 1);
});

test('a full group gets no fallback, other repositories get no board links, and odd refs are not linked', () => {
  const full = renderPilot({ repo: 'serg1210/swarm', tasks: ['a', 'b', 'c', 'd', 'e'].map((id) => slot('core/' + id)), shortage: 0 });
  assert.equal(full.split(site + '?task=').length, 6);
  assert.doesNotMatch(full, /#help/);
  const other = renderPilot({ repo: 'owner/demo', tasks: [slot('p/a')], shortage: 4 });
  assert.ok(!other.includes(site));
  assert.match(other, /Add 4 more small tasks/);
  const odd = renderPilot({ repo: 'serg1210/swarm', tasks: [slot('core/a?x=<b>')], shortage: 4 });
  assert.doesNotMatch(odd, /\?task=/);
  assert.doesNotMatch(odd, /--start/);
});
