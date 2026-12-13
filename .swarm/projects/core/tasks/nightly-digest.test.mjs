import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyDigest } from '../../../../src/digest.mjs';

const now = new Date('2026-12-12T23:00:00Z');
const r = (project, task, handle, ts) => ({ project, task, ts, signer: { handle } });
const projects = [
  { id: 'core', name: 'Swarm core', tasks: [{ id: 'a', title: 'Focus' }, { id: 'b', title: 'Effort' }, { id: 'c', title: 'Promise' }],
    milestones: [{ id: '1.0', title: 'v1.0 Promises', tasks: ['a', 'b'] }, { id: '1.1', title: 'v1.1 Ship day', tasks: ['c'] }] },
  { id: 'gtm', name: 'GTM harness', tasks: [{ id: 'faq', title: 'FAQ' }] },
  { id: 'idle', name: 'Idle', tasks: [] },
];

test('the last 24 hours, by project, with the versions that moved', () => {
  const receipts = [
    r('core', 'b', 'bob', '2026-12-12T20:00:00Z'),
    r('core', 'a', 'alice', '2026-12-12T10:00:00Z'),
    r('core', 'a', 'carol', '2026-12-12T11:00:00Z'),
    r('gtm', 'faq', 'dana', '2026-12-12T22:00:00Z'),
    r('gtm', 'zzz', 'erin', '2026-12-12T22:30:00Z'),
    r('core', 'c', 'old', '2026-12-11T22:00:00Z'),
    r('core', 'c', 'future', '2026-12-13T01:00:00Z'),
    r('core', 'c', 'again', '2026-12-12T15:00:00Z'),
    r('core', 'b', 'late', '2026-12-12T21:00:00Z'),
  ];
  const text = dailyDigest({ receipts, projects, now });
  const lines = text.trim().split('\n').filter(Boolean);
  assert.deepEqual(lines, [
    '# Swarm, 2026-12-12: 4 tasks merged',
    '## Swarm core',
    '- Focus (alice)',
    '- Effort (bob)',
    'v1.0 Promises: 2 tasks today',
    '## GTM harness',
    '- FAQ (dana)',
    '- zzz (erin)',
  ]);
});

test('singular forms', () => {
  const text = dailyDigest({ receipts: [r('core', 'c', 'alice', '2026-12-12T22:00:00Z')], projects, now });
  const lines = text.trim().split('\n').filter(Boolean);
  assert.deepEqual(lines, ['# Swarm, 2026-12-12: 1 task merged', '## Swarm core', '- Promise (alice)', 'v1.1 Ship day: 1 task today']);
});

test('a quiet day says so and nothing else', () => {
  assert.equal(dailyDigest({ receipts: [r('core', 'a', 'x', '2026-12-10T00:00:00Z')], projects, now }).trim(), '# Swarm, 2026-12-12: no merges in the last 24 hours');
  assert.equal(dailyDigest({ receipts: [], projects: [], now }).trim(), '# Swarm, 2026-12-12: no merges in the last 24 hours');
});

test('a handle is cleaned and never becomes a mention', () => {
  const text = dailyDigest({ receipts: [r('core', 'c', 'mallory\n## @everyone [x](y)', '2026-12-12T22:00:00Z')], projects, now });
  assert.ok(text.includes('- Promise (malloryeveryonexy)'));
  assert.ok(!text.includes('@'));
  assert.equal(text.split('\n').filter((l) => l.startsWith('## ')).length, 1);
});
