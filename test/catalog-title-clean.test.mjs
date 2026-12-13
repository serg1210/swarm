import test from 'node:test';
import assert from 'node:assert/strict';
import { publicTasks } from '../src/catalog-tasks.mjs';

const show = title => publicTasks('core', [Object.freeze({ ref: 'core/small', title, state: 'open', size: 'S' })])[0]?.title;

test('catalog titles drop bidi controls and control characters', () => {
  assert.equal(show('Fix ‮gnp.exe‬ now'), 'Fix gnp.exe now');
  assert.equal(show('‪A‫ ‭B‮'), 'A B');
  assert.equal(show('Add⁦ setup⁧ ⁨guide⁩'), 'Add setup guide');
  assert.equal(show('Ring\u0000\u0007 bell\u001b\u007f\u0085'), 'Ring bell');
  assert.equal(show('Fix\tsetup\r\nguide'), 'Fix setup guide');
});

test('catalog titles drop zero-width characters and skip titles left blank', () => {
  assert.equal(show('Fi​x‌ set‍up⁠'), 'Fix setup');
  assert.equal(show('a ​ b'), 'a b');
  assert.equal(show('​‌‍⁠﻿'), undefined);
  assert.equal(show(' ​ ⁠ ‮\u0007 '), undefined);
  const rows = publicTasks('core', [
    { ref: 'core/a', title: '​', state: 'open', size: 'S' },
    { ref: 'core/b', title: 'Real', state: 'open', size: 'S' },
  ]);
  assert.deepEqual(rows.map(r => r.ref), ['core/b']);
});

test('shortened titles are trimmed before the ellipsis and keep whole emoji', () => {
  assert.equal(show('a'.repeat(158) + ' bcd'), 'a'.repeat(158) + '…');
  assert.equal(show('a'.repeat(158) + ' ​‮  bcd'), 'a'.repeat(158) + '…');
  assert.equal(show('a'.repeat(161)), 'a'.repeat(159) + '…');
  assert.equal(show('🧰'.repeat(161)), '🧰'.repeat(159) + '…');
  assert.equal(show('Team 👩‍💻'), 'Team 👩‍💻');
});
