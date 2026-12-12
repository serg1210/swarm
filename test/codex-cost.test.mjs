import test from 'node:test';
import assert from 'node:assert/strict';
import { parseStream, estimateCost, PRICES } from '../src/runners/codex.mjs';
import { summarizeHistory } from '../src/history.mjs';
import { modelScorecard, renderScorecard } from '../src/scorecard.mjs';

// What `codex exec --json` prints: input_tokens includes cached_input_tokens.
const fakeCodex = [
  { type: 'thread.started', thread_id: 't1' },
  { type: 'item.completed', item: { type: 'agent_message', text: 'Done' } },
  { type: 'turn.completed', usage: { input_tokens: 1_000_000, cached_input_tokens: 600_000, output_tokens: 100_000 } },
].map((e) => JSON.stringify(e)).join('\n');

test('codex cost is estimated from tokens for a priced model', () => {
  const r = parseStream(fakeCodex);
  assert.deepEqual(r.tokens, { input: 1_000_000, cached: 600_000, output: 100_000 });
  const [inp, cached, out] = PRICES['gpt-5.3-codex'];
  const want = 0.4 * inp + 0.6 * cached + 0.1 * out;
  const est = estimateCost('gpt-5.3-codex', r.tokens);
  assert.equal(est.costEstimated, true);
  assert.ok(Math.abs(est.costUsd - want) < 1e-6);
  assert.equal(estimateCost('GPT-5.3-codex', r.tokens).costUsd, est.costUsd);
  assert.equal(estimateCost('gpt-6-astra', { input: 1_000_000, cached: 0, output: 0 }).costUsd, 10);
});

test('codex cost stays unknown for a model not in the table', () => {
  assert.deepEqual(estimateCost('gpt-9-unknown', { input: 10, output: 10 }), { costUsd: null });
  assert.deepEqual(estimateCost(null, {}), { costUsd: null });
  assert.equal(parseStream(fakeCodex).usage.costUsd, null);
});

test('estimated cost is flagged in history and scorecard', () => {
  const h = summarizeHistory([
    { runner: 'codex', status: 'submitted', usage: { costUsd: 1.5, costEstimated: true } },
    { runner: 'claude', status: 'submitted', usage: { costUsd: 2 } },
  ]);
  assert.equal(h.byRunner.codex.costEstimated, true);
  assert.equal(h.byRunner.claude.costEstimated, undefined);
  const rows = modelScorecard({
    receipts: [{ work: 'w1', agent: { model: 'gpt-5.5' }, usage: { costUsd: 3, costEstimated: true } }],
    pulls: [{ work: 'w1', merged: true }],
  });
  assert.equal(rows[0].costEstimated, true);
  assert.match(renderScorecard(rows), /~\$3\.00/);
});

test('codex cost: inherited keys are not models, and cached input is counted once', () => {
  for (const m of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) assert.deepEqual(estimateCost(m, { input: 10, output: 10 }), { costUsd: null });
  assert.equal(parseStream(fakeCodex).usage.inputTokens, 1_000_000);
});

test('estimated cost is labelled in the PR body and kept out of measured totals', async () => {
  const { costText } = await import('../src/board/github.mjs');
  const { leaderboard } = await import('../src/ledger.mjs');
  const siteParser = /API-equivalent cost \$(\d+(?:\.\d+)?)/; // as in site/index.html
  assert.equal(costText({ costUsd: 1.5 }), 'API-equivalent cost $1.50');
  assert.equal(costText({ costUsd: 1.5, costEstimated: true }), 'API-equivalent cost ~$1.50 (estimated)');
  assert.equal(siteParser.exec(costText({ costUsd: 1.5, costEstimated: true })), null);
  const receipt = (task, usage) => ({ valid: true, kind: 'receipt', project: 'p', task, signer: { id: 'w1', handle: 'ann' }, agent: { runner: 'x' }, ts: new Date().toISOString(), usage });
  const board = leaderboard([receipt('a', { costUsd: 2 }), receipt('b', { costUsd: 5, costEstimated: true })]);
  assert.equal(board.totals.costUsd, 2);
  assert.equal(board.workers[0].costUsd, 2);
  assert.equal(board.byProject.p.costUsd, 2);
  assert.equal(board.byProject.p.workers[0].costUsd, 2);
  assert.equal(Object.values(board.byProject.p.hours)[0].costUsd, 2);
  const est = board.recent.find((r) => r.task === 'p/b');
  assert.equal(est.costUsd, 5);
  assert.equal(est.costEstimated, true);
  assert.equal(board.recent.find((r) => r.task === 'p/a').costEstimated, undefined);
});
