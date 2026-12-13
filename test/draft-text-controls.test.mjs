import test from 'node:test';
import assert from 'node:assert/strict';
import { issueDraft } from '../src/issue-draft.mjs';

const input = Object.freeze({
  repo: 'team/widgets', issue: 7, title: 'Handle a missing key', outcome: 'Missing keys are safe',
  goal: 'Return an empty list for a missing key.', acceptance: Object.freeze(['No exception.']),
  paths: Object.freeze(['src/items.js']), testSource: 'export {};\n',
});

const hidden = ['‮', '‭', '⁦', '⁧', '⁨', '⁩', '​', '‌', '‍',
  '‎', '‏', '⁠', '﻿', '­', '\u0007', '\u0000', '\u001b', '\u007f', '\u0085'];

test('acceptance items refuse control and format characters', () => {
  for (const ch of [...hidden, '\t']) {
    const item = 'Tests' + ch + 'pass';
    assert.throws(() => issueDraft({ ...input, acceptance: ['Fine.', item] }), JSON.stringify(item));
  }
  for (const item of ['a\nb', 'a\r\nb', 'a b', 'a b']) {
    assert.throws(() => issueDraft({ ...input, acceptance: [item] }), /one line/);
  }
  const ok = ['Keys like "é" and 日本 still work.', 'Plain text.'];
  assert.ok(issueDraft({ ...input, acceptance: ok }).markdown.includes('## Acceptance\n- ' + ok.join('\n- ')));
});

test('the goal refuses control and format characters but keeps LF, CRLF and tabs', () => {
  for (const ch of [...hidden, '\r', '\v', '\f']) {
    const goal = 'Return' + ch + ' [] for a missing key.';
    assert.throws(() => issueDraft({ ...input, goal }), JSON.stringify(goal));
  }
  assert.throws(() => issueDraft({ ...input, goal: 'Line one.\r\rLine two.' }));
  assert.throws(() => issueDraft({ ...input, goal: 'Line one.\n\rLine two.' }));
  for (const goal of ['Return an empty list.\n\tKeep existing keys.', 'Line one.\r\nLine two.\r\n\tIndented.']) {
    assert.ok(issueDraft({ ...input, goal }).markdown.includes('## Goal\n' + goal));
  }
});
