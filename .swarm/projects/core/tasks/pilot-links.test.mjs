import test from 'node:test';
import assert from 'node:assert/strict';
import { renderPilot } from '../../../../src/pilot.mjs';

test('share the right slot with each volunteer, with a fallback for extra people', () => {
  const site = 'https://serg1210.github.io/swarm/';
  const tasks = ['core/a', 'core/b'].map(task => ({ task, title: 'Small job', preview: 'preview ' + task }));
  const show = (repo, shortage = 3) => renderPilot({ repo, tasks, shortage });
  const text = show('serg1210/swarm');
  const links = text.split('\n').filter(line => line.trim().startsWith(site + '?')).map(s => s.trim());
  assert.deepEqual(links, tasks.map(t => site + '?task=' + t.task));
  for (const t of tasks) assert.ok(text.includes(t.preview));
  assert.equal(text.split(site + '#help').length, 2);
  assert.doesNotMatch(text, /--start/);
  assert.ok(!show('elsewhere/repo').includes(site));
  assert.ok(!renderPilot({ repo: 'serg1210/swarm', shortage: 0, tasks: Array.from('abcde', id => ({ task: 'p/'+id, title: id, preview: id })) }).includes('#help'));
});
