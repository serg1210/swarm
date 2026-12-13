import test from 'node:test';
import assert from 'node:assert/strict';
import { publicTasks } from '../../../../src/catalog-tasks.mjs';

const show = title => publicTasks('core', [Object.freeze({ ref: 'core/small', title, state: 'open', size: 'S' })])[0]?.title;

test('a shortened title has no space before the ellipsis', () => {
  assert.equal(show('a'.repeat(158) + ' bcd'), 'a'.repeat(158) + '…');
});

test('zero-width only titles are blank', () => {
  assert.equal(show('\u200b\u200c\u200d\u2060\ufeff'), undefined);
  assert.equal(show(' \u200b \u2060 '), undefined);
});

test('bidi overrides and control characters do not reach the board', () => {
  assert.equal(show('Fix \u202egnp.exe\u202c now'), 'Fix gnp.exe now');
  assert.equal(show('Add\u2066 setup\u2069 guide'), 'Add setup guide');
  assert.equal(show('Ring\u0007 bell\u007f'), 'Ring bell');
  assert.equal(show('🧰'.repeat(161)), '🧰'.repeat(159) + '…');
});
