import test from 'node:test';
import assert from 'node:assert/strict';
import { ledgerMarkdown } from '../src/ledger-markdown.mjs';

const md = (worker) => ledgerMarkdown({ totals: { tasks: 1, workers: 1, costUsd: 0 }, workers: [{ id: 'cccc3333', tasks: 1, costUsd: 0, runners: [], ...worker }] });
const row = (worker) => md(worker).trimEnd().split('\n').at(-1);

test('links, HTML and emphasis in a handle are escaped', () => {
  assert.equal(row({ handle: '[docs](https://example.com)' }), '| \\[docs\\](https://example.com) | 1 | $0.00 | - |');
  assert.equal(row({ handle: '<b>*hi*</b>' }), '| \\<b\\>\\*hi\\*\\</b\\> | 1 | $0.00 | - |');
  assert.equal(row({ handle: 'a_b`c\\d|e' }), '| a\\_b\\`c\\\\d\\|e | 1 | $0.00 | - |');
});

test('worker ids and runner names are escaped, plain text is unchanged', () => {
  assert.equal(row({ id: '_id_' }), '| \\_id\\_ | 1 | $0.00 | - |');
  assert.equal(row({ handle: 'alice', runners: ['claude', '<x>'] }), '| alice | 1 | $0.00 | claude, \\<x\\> |');
});

test('whitespace folding and the header are kept', () => {
  const out = md({ handle: 'a\n\t*b*' });
  assert.ok(out.includes('| Worker | Tasks | Donated | Agents |\n| --- | ---: | ---: | --- |\n'));
  assert.ok(out.endsWith('| a \\*b\\* | 1 | $0.00 | - |\n'));
});
