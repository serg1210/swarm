import test from 'node:test';
import assert from 'node:assert/strict';
import { ledgerMarkdown } from '../../../../src/ledger-markdown.mjs';

test('literal punctuation in a handle or runner stays inside its cell', () => {
  const output = ledgerMarkdown({ totals: { tasks:1, workers:1, costUsd:0 },
    workers:[{ handle:'a\\|b [team](demo)', tasks:1, costUsd:0, runners:['[bot]', 'x\ny'] }] });
  const slash = String.fromCharCode(92);
  assert.equal(output.split('\n')[4], '| a' + slash.repeat(3) + '|b \\[team\\](demo) | 1 | $0.00 | \\[bot\\], x y |');
});
