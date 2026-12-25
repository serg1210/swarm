import test from 'node:test';
import assert from 'node:assert/strict';
import { ledgerMarkdown } from '../../../../src/ledger-markdown.mjs';

const md = (worker) => ledgerMarkdown({
  totals: { tasks: 1, workers: 1, costUsd: 0 },
  workers: [{ id: 'cccc3333', tasks: 1, costUsd: 0, runners: [], ...worker }],
});
const row = (worker) => md(worker).trimEnd().split('\n').at(-1);

test('a handle, id or runner name is never a mention', () => {
  assert.equal(row({ handle: '@octocat' }), '| @\u200boctocat | 1 | $0.00 | - |');
  assert.equal(row({ handle: 'a @b @org/team' }), '| a @\u200bb @\u200borg/team | 1 | $0.00 | - |');
  assert.equal(row({ id: '@id' }), '| @\u200bid | 1 | $0.00 | - |');
  assert.equal(row({ handle: 'alice', runners: ['claude', 'shell:@bot'] }), '| alice | 1 | $0.00 | claude, shell:@\u200bbot |');
});

test('a tilde shows as typed instead of striking out the name', () => {
  assert.equal(row({ handle: '~~sam~~' }), '| \\~\\~sam\\~\\~ | 1 | $0.00 | - |');
});

test('other names and the existing escapes are unchanged', () => {
  assert.equal(row({ handle: 'alice', runners: ['claude', 'shell:codex'] }), '| alice | 1 | $0.00 | claude, shell:codex |');
  assert.equal(row({ handle: '[a](b) <i>\n*c_d*|`e`\\' }), '| \\[a\\](b) \\<i\\> \\*c\\_d\\*\\|\\`e\\`\\\\ | 1 | $0.00 | - |');
  assert.ok(md({ handle: 'alice' }).startsWith('1 verified task from 1 worker, $0.00 API-equivalent quota donated.\n\n| Worker | Tasks | Donated | Agents |\n'));
});
