import test from 'node:test';
import assert from 'node:assert/strict';
import { stripVTControlCharacters } from 'node:util';
import { leaderboard, renderLeaderboard } from '../../../../src/ledger.mjs';

let n = 0;
const receipt = (project, usage, extra = {}) => ({
  valid: true, kind: 'receipt', project, task: `t${++n}`, ts: '2026-12-01T10:00:00Z',
  signer: { id: 'w1', handle: 'ann' }, agent: { runner: 'claude' }, linesChanged: 10, usage, ...extra,
});
const use = (inputTokens, outputTokens) => ({ inputTokens, outputTokens, costUsd: 0.1 });
const text = (board) => stripVTControlCharacters(renderLeaderboard(board));

test('receipts without usage never lower the tokens per merged task', () => {
  const board = leaderboard([
    receipt('city', use(1_000_000, 200_001)), receipt('city', use(300_000, 0)),
    receipt('city', use(0, 0)), receipt('city', null), receipt('city', use(-5, 100)), receipt('city', use(9_000_000, 1), { valid: false }),
  ]);
  const p = board.byProject.city;
  assert.equal(p.tokensPerTask, 750_001, 'the average covers only receipts that report tokens');
  assert.equal(p.tokenReports, 2);
  assert.equal(p.tasks, 5);
  assert.match(text(board), /^\s*city: 750,001 tokens per merged task \(2 of 5 report tokens\)$/m);
});

test('each project has its own line, and one that reports nothing says so', () => {
  const board = leaderboard([receipt('city', use(400, 100)), receipt('docs', null), receipt('docs', use(0, 0))]);
  assert.equal(board.byProject.docs.tokensPerTask, null);
  assert.equal(board.byProject.docs.tokenReports, 0);
  const out = text(board);
  assert.match(out, /^\s*city: 500 tokens per merged task \(1 of 1 report tokens\)$/m);
  assert.match(out, /^\s*docs: tokens not reported \(2 merged\)$/m);
  assert.doesNotMatch(out, /NaN|null|Infinity/);
  assert.ok(out.indexOf('ann') < out.indexOf('city:'), 'project lines follow the workers');
});

test('hidden characters in a project id do not reach the terminal', () => {
  const out = renderLeaderboard(leaderboard([receipt('ci\u001b]0;x\u0007ty\u202e', use(400, 100))]));
  assert.match(out, /500 tokens per merged task/);
  assert.doesNotMatch(out, /\u001b\]|[\u0007\u202e]/);
});

test('totals, workers and empty ledgers stay as they were', () => {
  const board = leaderboard([receipt('city', use(400, 100)), receipt('city', null)]);
  assert.equal(board.byProject.city.tokens, 500);
  assert.equal(board.totals.tasks, 2);
  const { byProject, ...older } = board;
  assert.ok(byProject);
  assert.match(text(older), /^Swarm ledger: 2 verified task/);
  const empty = text(leaderboard([]));
  assert.match(empty, /No merged receipts yet/);
  assert.doesNotMatch(empty, /tokens/);
});
