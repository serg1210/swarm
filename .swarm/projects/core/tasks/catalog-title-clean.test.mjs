import test from 'node:test';
import assert from 'node:assert/strict';
import { publicTasks } from '../../../../src/catalog-tasks.mjs';

const show = title => publicTasks('core', [Object.freeze({ ref: 'core/small', title, state: 'open', size: 'S' })])[0]?.title;

test('a shortened title has no space before the ellipsis', () => {
  assert.equal(show('a'.repeat(158) + ' bcd'), 'a'.repeat(158) + '…');
});

test('zero-width only titles are blank', () => {
  assert.equal(show('​‌‍⁠﻿'), undefined);
  assert.equal(show(' ​ ⁠ '), undefined);
});

test('bidi overrides and control characters do not reach the board', () => {
  assert.equal(show('Fix ‮gnp.exe‬ now'), 'Fix gnp.exe now');
  assert.equal(show('Add⁦ setup⁩ guide'), 'Add setup guide');
  assert.equal(show('Ring\u0007 bell\u007f'), 'Ring bell');
  assert.equal(show('🧰'.repeat(161)), '🧰'.repeat(159) + '…');
});
