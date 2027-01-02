import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openActivityJournal } from '../../../../src/activity-journal.mjs';
import { progressReporter } from '../../../../src/worker.mjs';

test('replay the last Phase 1 run after losing every GitHub write', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-replay-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const checks = ['unit-tests', 'task-1'];
  let now = 0;
  const options = { dir, repo: 'org/repo', project: 'core', task: 'core/example',
    provider: 'Codex', checks, authorized: true, now: () => now };
  const journal = openActivityJournal(options);
  const written = [];
  const board = { progress(_, row) {
    written.push([row.phase, journal.stats().sequence]);
    throw Error('offline');
  } };
  const report = progressReporter(board, { issue: 1 }, { runner: 'codex', journal, checks });
  // Relative seconds from #578. GitHub recorded both final checks in the same second.
  report('writing', { attempt: 1 });
  for (const seconds of [62, 118, 173, 227]) { now = seconds * 1000; journal.heartbeat(); }
  now = 250000;
  report('checking', { check: checks[0] });
  now = 309000;
  journal.heartbeat();
  now = 369000;
  report('checking', { check: checks[1] });
  report('verified');
  now = 373000;
  report('submitted', { pr: 8 });
  assert.deepEqual(written, [['writing', 1], ['checking', 2], ['checking', 3], ['verified', 4], ['submitted', 5]]);
  const restart = openActivityJournal({ ...options, sessionId: journal.sessionId });
  assert.deepEqual(restart.replay(2).map(({ event: e }) => [e.sequence, e.phase, e.check]),
    [[3, 'checking', 'task-1'], [4, 'verified', undefined], [5, 'submitted', undefined]]);
  assert.equal(restart.stats().queued, 5);
});
