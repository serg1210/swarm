import test from 'node:test';
import assert from 'node:assert/strict';
import { releaseNotes } from '../../../../src/release.mjs';

const receipt = (task, handle, ts, inputTokens, outputTokens, costUsd) => ({ project: 'core', task, ts, signer: { handle }, usage: { inputTokens, outputTokens, costUsd } });

const milestone = { id: '1.0', title: 'v1.0 Promises', benefit: 'Every version shows its promise date' };
const tasks = [
  { ref: 'core/focus', title: 'Pick tasks from the current version first', outcome: 'Agents finish one version at a time' },
  { ref: 'core/effort', title: 'Estimate effort in tokens' },
  { ref: 'core/lint', title: 'Refuse versions that are too big', outcome: 'Versions stay small' },
];
const receipts = [
  receipt('focus', 'alice', '2026-12-13T10:00:00Z', 900000, 100000, 0.5),
  receipt('focus', 'bob', '2026-12-13T11:00:00Z', 5, 5, 9),
  receipt('effort', 'bob', '2026-12-13T12:00:00Z', 100000, 13000, 0.25),
  receipt('lint', 'alice', '2026-12-14T09:00:00Z', 180000, 7000, 0.26),
  receipt('other', 'carol', '2026-12-14T09:00:00Z', 1, 1, 1),
];

test('notes carry the benefit, the margin, the outcomes, the credits and the totals', () => {
  const notes = releaseNotes({ milestone, tasks, receipts, promise: { openedAt: '2026-12-12T12:00:00Z', promiseAt: '2026-12-19T12:00:00Z' }, shippedAt: '2026-12-14T12:00:00Z' });
  const lines = notes.split('\n');
  assert.equal(lines[0], '# v1.0 Promises');
  assert.equal(lines[1], '');
  assert.equal(lines[2], 'Every version shows its promise date');
  assert.ok(lines.includes('Promised Dec 19, shipped Dec 14: 5 days early.'));
  assert.ok(lines.includes('Open to ship: 48 hours.'));
  const what = notes.split("## What's in it")[1].split('## Built by')[0];
  assert.deepEqual(what.trim().split('\n'), ['- Agents finish one version at a time', '- Estimate effort in tokens', '- Versions stay small']);
  const built = notes.split('## Built by')[1].trim().split('\n');
  assert.deepEqual(built.slice(0, 2), ['- alice (2 tasks)', '- bob (1 task)']);
  assert.ok(!notes.includes('carol'), 'receipts of other tasks do not count');
  assert.equal(lines.filter(Boolean).at(-1), '3 tasks · 1.3M tokens · $1.01 of donated quota');
});

test('stage, demo, late and on-time versions', () => {
  const game = { ...milestone, stage: 'alpha', demo: 'https://example.org/play' };
  const late = releaseNotes({ milestone: game, tasks, receipts, promise: { openedAt: '2026-12-10T12:00:00Z', promiseAt: '2026-12-13T12:00:00Z' }, shippedAt: '2026-12-14T12:00:00Z' });
  assert.ok(late.split('\n').includes('Stage: alpha'));
  assert.ok(late.split('\n').includes('Try it: https://example.org/play'));
  assert.ok(late.split('\n').includes('Promised Dec 13, shipped Dec 14: 1 day late.'));
  const onTime = releaseNotes({ milestone, tasks, receipts, promise: { openedAt: '2026-12-10T12:00:00Z', promiseAt: '2026-12-14T18:00:00Z' }, shippedAt: '2026-12-14T12:00:00Z' });
  assert.ok(onTime.split('\n').includes('Promised Dec 14, shipped Dec 14: on time.'));
});

test('no promise and small numbers', () => {
  const notes = releaseNotes({ milestone, tasks: tasks.slice(1, 2), receipts: [receipt('effort', 'bob', '2026-12-13T12:00:00Z', 400, 50, 0.004)], shippedAt: '2026-12-14T12:00:00Z' });
  assert.ok(!notes.includes('Promised'));
  assert.ok(!notes.includes('Open to ship'));
  assert.equal(notes.split('\n').filter(Boolean).at(-1), '1 task · 450 tokens · $0.00 of donated quota');
});

test('a handle is cleaned and never becomes a mention', () => {
  const evil = 'eve\n# Owned @torvalds [x](https://evil.example)';
  const notes = releaseNotes({ milestone, tasks: tasks.slice(0, 1), receipts: [receipt('focus', evil, '2026-12-13T10:00:00Z', 10, 10, 0.01)], shippedAt: '2026-12-14T12:00:00Z' });
  const built = notes.split('## Built by')[1].trim().split('\n')[0];
  assert.equal(built, '- eveOwnedtorvaldsxhttpsevil.example (1 task)');
  assert.ok(!notes.includes('@'));
  assert.ok(!notes.includes('# Owned'));
  const blank = releaseNotes({ milestone, tasks: tasks.slice(0, 1), receipts: [receipt('focus', '<>!', '2026-12-13T10:00:00Z', 10, 10, 0.01)], shippedAt: '2026-12-14T12:00:00Z' });
  assert.ok(blank.includes('- anon (1 task)'));
  const long = releaseNotes({ milestone, tasks: tasks.slice(0, 1), receipts: [receipt('focus', 'x'.repeat(60), '2026-12-13T10:00:00Z', 10, 10, 0.01)], shippedAt: '2026-12-14T12:00:00Z' });
  assert.ok(long.includes(`- ${'x'.repeat(39)} (1 task)`));
});
