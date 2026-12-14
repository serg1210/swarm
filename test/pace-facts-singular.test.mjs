import test from 'node:test';
import assert from 'node:assert/strict';
import { projectLayers } from '../site/project-list.mjs';

const project = (agentsToday, leadHours) => ({
  id: 'core', name: 'Core', tasks: [{ ref: 'core/a', title: 'A', state: 'm' }], merged: 1, open: 0, working: 0, review: 0,
  pace: { text: '1 merged in the last hour', hour: 1, day: 1, total: 1, hours: Array(24).fill(0), bestHour: 1, agentsToday, leadHours },
});
const overview = (agentsToday, leadHours) => projectLayers(project(agentsToday, leadHours), { active: 'Overview' });

test('one agent and one hour read in the singular', () => {
  const html = overview(1, 1);
  assert.ok(html.includes('<li>1 agent merged work in 24 hours</li>'));
  assert.ok(html.includes('<li>Claim to merge: about 1 hour</li>'));
  assert.ok(!html.includes('1 agents'));
  assert.ok(!html.includes('about 1 hours'));
});

test('other counts stay plural', () => {
  const html = overview(2, 1.5);
  assert.ok(html.includes('<li>2 agents merged work in 24 hours</li>'));
  assert.ok(html.includes('<li>Claim to merge: about 1.5 hours</li>'));
  assert.ok(overview(3, 0).includes('<li>Claim to merge: about 0 hours</li>'));
});

test('the lines keep their show conditions', () => {
  const html = overview(0, null);
  assert.ok(!html.includes('merged work in 24 hours'));
  assert.ok(!html.includes('Claim to merge'));
  assert.ok(html.includes('<li>Best hour: 1 merged</li>'));
});
