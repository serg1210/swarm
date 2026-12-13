import test from 'node:test';
import assert from 'node:assert/strict';
import { issueDraft } from '../src/issue-draft.mjs';

const input = Object.freeze({
  repo: 'team/widgets', issue: 7, title: 'Handle a missing key', outcome: 'Missing keys are safe',
  goal: 'Return an empty list for a missing key.', acceptance: Object.freeze(['No exception.']),
  paths: Object.freeze(['src/items.js']), testSource: 'export {};\n',
});

test('acceptance items refuse control and format characters', () => {
  for (const item of ['Tests ‮pass', 'Ring\u0007', 'zero​width', 'a⁦b⁩',
    'soft­hyphen', 'a\tb', 'a\u0000b', 'bom﻿', 'a\u001b[2Jb']) {
    assert.throws(() => issueDraft({ ...input, acceptance: ['Fine.', item] }), /control or format/, JSON.stringify(item));
  }
  for (const item of ['a\nb', 'a\r\nb', 'a b']) {
    assert.throws(() => issueDraft({ ...input, acceptance: [item] }), /one line/, JSON.stringify(item));
  }
});

test('the goal refuses control and format characters', () => {
  for (const goal of ['Return ‮[]', 'Return⁦ []⁩', 'Escape \u001b[2J', 'Zero﻿width',
    'zero​width', 'Ring\u0007', 'lone\rreturn', 'a\u0000b', 'a\vb', 'a\fb', 'a\u0085b']) {
    assert.throws(() => issueDraft({ ...input, goal }), /control or format/, JSON.stringify(goal));
  }
});

test('the goal keeps LF, CRLF and tabs', () => {
  for (const goal of ['Return an empty list.\n\tKeep existing keys.', 'First line.\r\nSecond line.\r\n\tIndented.']) {
    assert.ok(issueDraft({ ...input, goal }).markdown.includes('## Goal\n' + goal + '\n'), JSON.stringify(goal));
  }
});

test('plain text still produces the same draft', () => {
  const { markdown } = issueDraft({ ...input, acceptance: ['No exception.', 'Uses ünïcödé — fine.'] });
  assert.ok(markdown.includes('## Acceptance\n- No exception.\n- Uses ünïcödé — fine.\n'));
});
