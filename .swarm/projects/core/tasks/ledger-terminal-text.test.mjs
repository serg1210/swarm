import test from 'node:test';
import assert from 'node:assert/strict';

process.env.NO_COLOR = '1';
const { leaderboard, renderLeaderboard } = await import('../../../../src/ledger.mjs');

const receipt = (id, handle, runner) => ({
  valid: true, kind: 'receipt', signer: { id, handle }, ts: '2026-12-01T00:00:00Z',
  project: 'core', task: 'x', agent: { runner }, usage: { costUsd: 0.5 },
});

test('handles and runner names print as one line of plain text', () => {
  const board = leaderboard([
    receipt('aaaa1111', 'eve\u001b]0;owned\u0007\u202eevil\n  2. mallory', 'claude\u001b[2J'),
    receipt('bbbb2222', 'bob', 'codex'),
  ]);
  const text = renderLeaderboard(board);
  assert.doesNotMatch(text, /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/u);
  const rows = text.split('\n').filter((line) => /^\s+\d+\. /.test(line));
  assert.equal(rows.length, 2, 'one row per worker');
  assert.match(rows[0], /eve.*evil.*mallory.*aaaa1111/);
  assert.match(rows[0], /claude/);
  assert.equal(board.workers[0].handle, 'eve\u001b]0;owned\u0007\u202eevil\n  2. mallory', 'data keeps the signed handle');
});
