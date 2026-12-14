import test from 'node:test';
import assert from 'node:assert/strict';
import { projectLayers } from '../../../../site/project-list.mjs';

const project = (agentsToday, leadHours) => ({
  id: 'core', name: 'Core', tasks: [{ ref: 'core/a', title: 'A', state: 'm' }], merged: 1, open: 0, working: 0, review: 0,
  pace: { text: '1 merged in the last hour', hour: 1, day: 1, total: 1, hours: Array(24).fill(0), bestHour: 1, agentsToday, leadHours },
});

test('the Overview pace facts use the singular for one agent and one hour', () => {
  const html = projectLayers(project(1, 1), { active: 'Overview' });
  assert.ok(html.includes('<li>1 agent merged work in 24 hours</li>'), 'one agent reads "1 agent"');
  assert.ok(html.includes('<li>Claim to merge: about 1 hour</li>'), 'one hour reads "about 1 hour"');
});

test('other counts keep the plural', () => {
  const html = projectLayers(project(2, 1.5), { active: 'Overview' });
  assert.ok(html.includes('<li>2 agents merged work in 24 hours</li>'), 'expected: <li>2 agents merged work in 24 hours</li>');
  assert.ok(html.includes('<li>Claim to merge: about 1.5 hours</li>'), 'expected: <li>Claim to merge: about 1.5 hours</li>');
});
