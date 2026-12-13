import test from 'node:test';
import assert from 'node:assert/strict';
import { publicTasks } from '../src/catalog-tasks.mjs';

const task = (title, extra = {}) => Object.freeze({ ref: 'core/small', title, state: 'open', size: 'S', ...extra });
const show = title => publicTasks('core', [task(title)])[0]?.title;

test('catalog titles drop bidi controls', () => {
  assert.equal(show('Fix ‮gnp.exe‬ now'), 'Fix gnp.exe now');
  assert.equal(show('a‪b‫c‬d‭e‮f'), 'abcdef');
  assert.equal(show('Add⁦ setup⁩ guide'), 'Add setup guide');
  assert.equal(show('a⁦b⁧c⁨d⁩e'), 'abcde');
});

test('catalog titles drop control characters but still fold whitespace controls', () => {
  assert.equal(show('Ring\u0007 bell\u007f'), 'Ring bell');
  assert.equal(show('a\u0000b\u001bc\u0085d\u009fe'), 'abcde');
  assert.equal(show('Fix\r\nsetup\u000bguide\u000c'), 'Fix setup guide');
});

test('catalog titles drop zero-width characters and skip titles left blank', () => {
  assert.equal(show('Fi​x‌ ‍set⁠up﻿'), 'Fix setup');
  assert.equal(show('​‌‍⁠﻿'), undefined);
  assert.equal(show(' ​ ⁠ '), undefined);
  assert.equal(show('‮\u0007⁦'), undefined);
  assert.deepEqual(publicTasks('core', [task('Real'), task('​', { ref: 'core/other' })]).map(t => t.ref), ['core/small']);
});

test('shortened catalog titles have no space before the ellipsis', () => {
  assert.equal(show('a'.repeat(158) + ' bcd'), 'a'.repeat(158) + '…');
  assert.equal(show('a'.repeat(158) + '  ​  bcd'), 'a'.repeat(158) + '…');
  assert.equal(show('a'.repeat(160)), 'a'.repeat(160));
  assert.equal(show('a'.repeat(161)), 'a'.repeat(159) + '…');
});

test('cleaning keeps whole emoji and the 160 code point limit', () => {
  assert.equal(show('🧰'.repeat(161)), '🧰'.repeat(159) + '…');
  assert.equal(show('‮' + '🧰'.repeat(160) + '‬'), '🧰'.repeat(160));
  const long = show('🧰​'.repeat(200));
  assert.equal(long, '🧰'.repeat(159) + '…');
  assert.equal(Array.from(long).length, 160);
});
