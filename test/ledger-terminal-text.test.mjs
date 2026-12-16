import test from 'node:test';
import assert from 'node:assert/strict';
import { leaderboard, renderLeaderboard } from '../src/ledger.mjs';

test('only rendered worker fields lose controls, format characters and line separators', () => {
  const handle = 'Zoë\u001b\r\n\u202e\u2028猫';
  const runner = 'co\u009b\u2066\u2029dex';
  const board = leaderboard([{valid:true, kind:'receipt', project:'core', task:'one',
    ts:'2026-01-01T00:00:00Z', signer:{id:'abcd1234',handle}, agent:{runner}}]);
  const before = structuredClone(board);
  const safe = structuredClone(board);
  safe.workers[0].handle = 'Zoë     猫';
  safe.workers[0].runners = ['co   dex'];
  const rendered = renderLeaderboard(board);
  assert.equal(rendered, renderLeaderboard(safe));
  assert.ok(rendered.includes('Zoë     猫'.padEnd(18)));
  assert.ok(rendered.includes('co   dex'));
  assert.deepEqual(structuredClone(board), before);
  assert.equal(board.workers[0].handle, handle);
  assert.deepEqual(board.workers[0].runners, [runner]);
});
