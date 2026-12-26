import test from 'node:test';
import assert from 'node:assert/strict';
import { stripVTControlCharacters } from 'node:util';
import { leaderboard, receiptImpact, renderLeaderboard } from '../src/ledger.mjs';

const receipt = (project, task, inputTokens, outputTokens) => ({
  valid: true, kind: 'receipt', project, task, ts: '2026-12-01T10:00:00Z',
  signer: { id: 'w1', handle: 'ann' }, agent: { runner: 'claude' }, linesChanged: 10,
  usage: { inputTokens, outputTokens, costUsd: 0 },
});
const lines = (board) => stripVTControlCharacters(renderLeaderboard(board)).split('\n');

test('tokens per merged task averages only receipts with usable counts', () => {
  const receipts = [
    receipt('core', 'a', 1000, 1), receipt('core', 'b', 0, 2000), receipt('core', 'zero', 0, 0),
    receipt('core', 'missing', undefined, 50), receipt('core', 'text', '900', 50),
    receipt('core', 'fraction', 1.5, 50), receipt('core', 'unsafe', 2 ** 53, 50),
    { ...receipt('core', 'none'), usage: undefined },
  ];
  const { core } = leaderboard(receipts).byProject;
  assert.equal(core.tasks, 8);
  assert.equal(core.tokenReports, 2);
  assert.equal(core.tokenReports, receiptImpact(receipts).reports);
  assert.equal(core.tokensPerTask, 1501, '1500.5 rounds to a whole number');
});

test('project lines follow the workers and leave the earlier lines alone', () => {
  const board = leaderboard([receipt('core', 'a', 248_000, 989), receipt('core', 'b', 0, 0), receipt('docs', 'c', 0, 0)]);
  const { byProject, ...older } = board;
  assert.equal(byProject.docs.tokensPerTask, null);
  assert.deepEqual(lines(board), [
    ...lines(older),
    '  core: 248,989 tokens per merged task (1 of 2 report tokens)',
    '  docs: tokens not reported (1 merged)',
  ]);
});

test('a project without merged work gets no line', () => {
  const board = leaderboard([]);
  assert.deepEqual(lines({ ...board, byProject: { idle: { tasks: 0, tokenReports: 0, tokensPerTask: null } } }), lines(board));
});

test('a project id cannot add lines or control characters to the terminal', () => {
  const board = leaderboard([receipt('co\nre\u202e', 'a', 400, 100)]);
  assert.equal(lines(board).at(-1), '  co re : 500 tokens per merged task (1 of 1 report tokens)');
});
