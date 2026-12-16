import test from 'node:test';
import assert from 'node:assert/strict';
import { projectLayers } from '../site/project-list.mjs';

const project = pace => ({
  id: 'core', name: 'Core', tasks: [{ ref: 'core/a', title: 'A', state: 'm' }], merged: 1, open: 0, working: 0, review: 0,
  pace: pace && { text: '1 merged in the last hour', hour: 1, day: 1, total: 1, hours: Array(24).fill(0), bestHour: 1, ...pace },
});
const overview = pace => projectLayers(project(pace), { active: 'Overview' });

test('one agent and a one-hour claim-to-merge time read in the singular', () => {
  const html = overview({ agentsToday: 1, leadHours: 1 });
  assert.ok(html.includes('<li>1 agent merged work in 24 hours</li>'));
  assert.ok(html.includes('<li>Claim to merge: about 1 hour</li>'));
  assert.ok(!html.includes('1 agents'));
  assert.ok(!html.includes('about 1 hours'));
});

test('other counts keep the plural', () => {
  const many = overview({ agentsToday: 2, leadHours: 1.5 });
  assert.ok(many.includes('<li>2 agents merged work in 24 hours</li>'));
  assert.ok(many.includes('<li>Claim to merge: about 1.5 hours</li>'));
  const more = overview({ agentsToday: 11, leadHours: 0.5 });
  assert.ok(more.includes('<li>11 agents merged work in 24 hours</li>'));
  assert.ok(more.includes('<li>Claim to merge: about 0.5 hours</li>'));
  assert.ok(overview({ agentsToday: 3, leadHours: 0 }).includes('<li>Claim to merge: about 0 hours</li>'));
});

test('each line still shows only under its existing condition', () => {
  const none = overview({ agentsToday: 0, leadHours: null });
  assert.ok(!none.includes('merged work in 24 hours'));
  assert.ok(!none.includes('Claim to merge'));
  const agentOnly = overview({ agentsToday: 1 });
  assert.ok(agentOnly.includes('<li>1 agent merged work in 24 hours</li>'));
  assert.ok(!agentOnly.includes('Claim to merge'));
  const leadOnly = overview({ agentsToday: 0, leadHours: 1 });
  assert.ok(!leadOnly.includes('merged work in 24 hours'));
  assert.ok(leadOnly.includes('<li>Claim to merge: about 1 hour</li>'));
});

test('the other pace facts and the pace strip are unchanged', () => {
  const html = overview({ agentsToday: 1, leadHours: 1 });
  assert.ok(html.includes('<li>Pace: 1 merged in the last hour</li>'));
  assert.ok(html.includes('<li>Quota unavailable</li>'));
  assert.ok(html.includes('<li>Best hour: 1 merged</li>'));
  assert.ok(html.includes('class="pace-strip"'));
  const missing = overview(null);
  assert.ok(missing.includes('<li>Pace: Merge history unavailable</li>'));
  assert.ok(!missing.includes('class="pace-strip"'));
});
