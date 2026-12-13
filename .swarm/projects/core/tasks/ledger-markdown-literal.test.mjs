import test from 'node:test';
import assert from 'node:assert/strict';
import { ledgerMarkdown } from '../../../../src/ledger-markdown.mjs';

const row = (worker) => ledgerMarkdown({ totals: { tasks: 1, workers: 1, costUsd: 0 }, workers: [{ id: 'cccc3333', tasks: 1, costUsd: 0, runners: [], ...worker }] }).trimEnd().split('\n').at(-1);

test('Markdown in a handle renders as typed', () => {
  assert.equal(row({ handle: '[docs](https://example.com)' }), '| \\[docs\\](https://example.com) | 1 | $0.00 | - |');
  assert.equal(row({ handle: '<b>*hi*</b>' }), '| \\<b\\>\\*hi\\*\\</b\\> | 1 | $0.00 | - |');
  assert.equal(row({ handle: 'a_b`c\\d' }), '| a\\_b\\`c\\\\d | 1 | $0.00 | - |');
  assert.equal(row({ handle: 'b|ob' }), '| b\\|ob | 1 | $0.00 | - |');
});

test('runner names and ids are escaped too, plain handles are unchanged', () => {
  assert.equal(row({ handle: 'alice', runners: ['claude', '*x*'] }), '| alice | 1 | $0.00 | claude, \\*x\\* |');
  assert.equal(row({ id: '[id]' }), '| \\[id\\] | 1 | $0.00 | - |');
});
