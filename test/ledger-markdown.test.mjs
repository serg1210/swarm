import test from 'node:test';
import assert from 'node:assert/strict';
import { ledgerMarkdown } from '../src/ledger-markdown.mjs';

test('ledgerMarkdown: totals sentence, table and one trailing newline', () => {
  const md = ledgerMarkdown({
    totals: { tasks: 4, workers: 2, costUsd: 1.75 },
    workers: [
      { id: 'aaaa1111', handle: 'alice', tasks: 3, costUsd: 1.5, runners: ['claude', 'codex'] },
      { id: 'bbbb2222', handle: 'b|ob', tasks: 1, costUsd: 0.25, runners: [] },
    ],
  });
  assert.equal(
    md,
    [
      '4 verified tasks from 2 workers, $1.75 API-equivalent quota donated.',
      '',
      '| Worker | Tasks | Donated | Agents |',
      '| --- | ---: | ---: | --- |',
      '| alice | 3 | $1.50 | claude, codex |',
      '| b\\|ob | 1 | $0.25 | - |',
      '',
    ].join('\n'),
  );
});

test('ledgerMarkdown: singular forms; a missing or empty handle falls back to the id', () => {
  const md = ledgerMarkdown({
    totals: { tasks: 1, workers: 1, costUsd: 0 },
    workers: [
      { id: 'cccc3333', handle: '', tasks: 1, costUsd: 0, runners: ['claude'] },
      { id: 'dddd4444', tasks: 0, costUsd: 0, runners: [] },
    ],
  });
  assert.ok(md.startsWith('1 verified task from 1 worker, $0.00 API-equivalent quota donated.\n\n'));
  assert.ok(md.includes('| cccc3333 | 1 | $0.00 | claude |\n'));
  assert.ok(md.includes('| dddd4444 | 0 | $0.00 | - |\n'));
  assert.ok(md.endsWith('|\n'));
});

test('ledgerMarkdown: an empty ledger', () => {
  assert.equal(ledgerMarkdown({ totals: { tasks: 0, workers: 0, costUsd: 0 }, workers: [] }), 'No merged receipts yet.\n');
});
