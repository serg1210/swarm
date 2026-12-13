import test from 'node:test';
import assert from 'node:assert/strict';
import { issueDraft } from '../../../../src/issue-draft.mjs';

const input = Object.freeze({
  repo: 'team/widgets', issue: 7, title: 'Handle a missing key', outcome: 'Missing keys are safe',
  goal: 'Return an empty list for a missing key.', acceptance: ['No exception.'],
  paths: ['src/items.js'], testSource: 'export {};\n',
});

test('hidden characters in acceptance items are refused', () => {
  for (const item of ['Tests ‮pass', 'Ring\u0007', 'zero​width', 'a⁦b⁩', 'soft­hyphen']) {
    assert.throws(() => issueDraft({ ...input, acceptance: ['Fine.', item] }), JSON.stringify(item));
  }
});

test('hidden characters in the goal are refused, but lines and tabs stay', () => {
  for (const goal of ['Return ‮[]', 'Return⁦ []⁩', 'Escape \u001b[2J', 'Zero﻿width']) {
    assert.throws(() => issueDraft({ ...input, goal }), JSON.stringify(goal));
  }
  const goal = 'Return an empty list.\n\tKeep existing keys.';
  assert.ok(issueDraft({ ...input, goal }).markdown.includes('## Goal\n' + goal));
});
