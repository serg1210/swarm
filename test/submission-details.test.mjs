import test from 'node:test';
import assert from 'node:assert/strict';
import * as feed from '../site/activity.mjs';
import { costText } from '../src/board/github.mjs';

test('worker descriptions distinguish unmetered work from measured zero', () => {
  for (const usage of [null, undefined, {}, { costUsd: null }, { costUsd: NaN }]) {
    assert.equal(costText(usage), 'cost unmetered');
  }
  assert.equal(costText({ costUsd: 0 }), 'API-equivalent cost $0.00');
});

test('submitted activity omits unavailable measurements even after caching', () => {
  for (const [body, trusted, expected] of [
    ['Swarm submission for core/issue-359', true, ''],
    ['5 line(s) changed, cost unmetered', true, '5 lines'],
    ['1 line(s) changed, API-equivalent cost ~$5.00 (estimated)', true, '1 line'],
    ['0 line(s) changed, API-equivalent cost $0.00', true, '0 lines, $0.00'],
    ['API-equivalent cost $4.00', true, '$3.00'],
    ['API-equivalent cost $1.25', true, '$1.25'],
    ['5 line(s) changed, API-equivalent cost $1.00', false, '5 lines'],
  ]) {
    const pr = { number: 373, created_at: '2026-12-16T07:21:43Z', state: 'open', body };
    const [cached] = feed.pageForReuse('pulls', [pr]);
    assert.equal(feed.submissionDetails(body, trusted), expected);
    assert.equal(feed.submissionDetails(cached.body, trusted), expected);
  }
});

test('recent receipts preserve unknown cost after merge without changing totals', async () => {
  const { leaderboard } = await import('../src/ledger.mjs');
  const row = { valid: true, kind: 'receipt', project: 'core', task: 'example',
    signer: { id: 'worker', handle: 'example' }, agent: { runner: 'Codex' },
    linesChanged: 5, ts: '2026-12-16T07:21:43Z' };
  const board = leaderboard([{}, { costUsd: 0 }, { costUsd: 1.25 }].map(usage => ({ ...row, usage })));
  assert.deepEqual(board.recent.map(r => r.costUsd), [1.25, 0, null]);
  assert.equal(board.totals.costUsd, 1.25);
  assert.equal(board.totals.tasks, 3);
});
