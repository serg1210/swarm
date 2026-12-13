import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStatus } from '../src/status.mjs';

const NOW = Date.parse('2026-12-12T20:00:00Z');
const ago = (min) => new Date(NOW - min * 60000).toISOString();
const run = (over) => buildStatus({ now: NOW, tasks: [], claims: [], pulls: [], issues: [], checkins: [], ...over });
const byKey = (r) => Object.fromEntries(r.items.map((i) => [i.key, i]));
const pull = (over) => ({ state: 'open', draft: false, updated_at: ago(5), checks: 'success', review: 'none', addedTaskFiles: [], body: '', ...over });

test('duplicate task rows: the highest-ranked state wins', () => {
  const r = run({
    tasks: [
      { project: 'core', id: 'x', title: 'Open copy', state: 'open' },
      { project: 'core', id: 'x', title: 'Done copy', state: 'done', mergedAt: ago(10) },
    ],
    claims: [{ task: 'core/x', worker: 'w', agent: 'claude', at: ago(5) }],
  });
  assert.equal(r.items.length, 1);
  assert.deepEqual([r.items[0].title, r.items[0].state, r.items[0].section], ['Done copy', 'merged', 'shipped']);
});

test('a live claim on a done or parked task does not make it working', () => {
  const r = byKey(run({
    tasks: [{ project: 'core', id: 'p', title: 'P', state: 'parked' }],
    claims: [{ task: 'core/p', worker: 'w', agent: 'codex', at: ago(1) }],
  }));
  assert.equal(r['task:core/p'].state, 'parked');
});

test('a claimed task with no claim on record is open, with no time', () => {
  const r = byKey(run({ tasks: [{ project: 'core', id: 'c', title: 'C', state: 'claimed' }] }));
  assert.deepEqual([r['task:core/c'].state, r['task:core/c'].updatedAt], ['open', null]);
});

test('approved pull requests with checks still running wait on checks', () => {
  const r = byKey(run({ pulls: [pull({ number: 7, title: 'Pending', review: 'approved', checks: 'pending' })] }));
  assert.deepEqual([r['pr:7'].state, r['pr:7'].section], ['checks-pending', 'waiting']);
});

test('merged Swarm submissions are not listed as changes', () => {
  const r = run({ pulls: [pull({ number: 8, title: '[swarm] core/x: Done', state: 'closed', merged_at: ago(30) })] });
  assert.deepEqual(r.items, []);
  assert.equal(r.summary.openPulls, 0);
});

test('closed issues, other issue kinds and "Fixes"/"Resolves" are not gaps', () => {
  const r = run({
    issues: [
      { number: 1, title: 'Closed', kind: 'other', state: 'closed', updated_at: ago(5) },
      { number: 2, title: 'Fixed by a PR', kind: 'other', updated_at: ago(5) },
      { number: 3, title: 'Resolved by a PR', kind: 'other', updated_at: ago(5) },
      { number: 4, title: 'Log', kind: 'task-log', updated_at: ago(5) },
    ],
    pulls: [pull({ number: 9, title: 'Both', body: 'Fixes #2 and resolves #3' })],
  });
  assert.deepEqual(r.items.filter((i) => i.kind === 'gap'), []);
});

test('a queued task file is not listed twice across pull requests', () => {
  const file = '.swarm/projects/gtm/tasks/q.md';
  const r = run({ pulls: [pull({ number: 10, title: 'A', addedTaskFiles: [file] }), pull({ number: 11, title: 'B', addedTaskFiles: [file] })] });
  const queued = r.items.filter((i) => i.kind === 'queued-task');
  assert.deepEqual(queued.map((q) => [q.key, q.project, q.links.pr]), [['queued:gtm/q', 'gtm', 10]]);
});

test('a session that checked in from the future is not active', () => {
  const r = byKey(run({ checkins: [{ session: 'f', agent: 'codex', project: 'core', phase: 'coding', at: new Date(NOW + 60000).toISOString() }] }));
  assert.equal(r['session:f'].state, 'stopped');
});
