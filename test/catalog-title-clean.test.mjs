import test from 'node:test';
import assert from 'node:assert/strict';
import { publicTasks } from '../src/catalog-tasks.mjs';

const task = (title, extra = {}) => Object.freeze({ ref: 'core/small', title, state: 'open', size: 'S', ...extra });
const show = title => publicTasks('core', [task(title)])[0]?.title;
const ELLIPSIS = '\u{2026}';

test('bidi overrides and isolates are removed', () => {
  assert.equal(show('Fix \u{202e}gnp.exe\u{202c} now'), 'Fix gnp.exe now');
  assert.equal(show('\u{202a}\u{202b}\u{202c}\u{202d}\u{202e}A\u{2066}\u{2067}\u{2068}\u{2069}B'), 'AB');
  assert.equal(show('Add\u{2066} setup\u{2069} guide'), 'Add setup guide');
});

test('control characters are removed but tabs and newlines still fold', () => {
  assert.equal(show('Ring\x07 bell\x7f'), 'Ring bell');
  assert.equal(show('a\x00b\x1bc\x85d'), 'abcd');
  assert.equal(show('Fix\t\n\r\v\fsetup'), 'Fix setup');
});

test('zero-width characters are removed and titles made of them are skipped', () => {
  assert.equal(show('Fi\u{200b}x\u{200c} se\u{200d}t\u{2060}up\u{feff}'), 'Fix setup');
  assert.equal(show('\u{200b}\u{200c}\u{200d}\u{2060}'), undefined);
  assert.equal(show(' \u{200b} \u{2060} \u{202e}\x07 '), undefined);
  assert.deepEqual(publicTasks('core', [task('\u{200b}'), task('Real', { ref: 'core/other' })]).map(t => t.ref), ['core/other']);
});

test('a shortened title is trimmed before the ellipsis', () => {
  assert.equal(show('a'.repeat(158) + ' bcd'), 'a'.repeat(158) + ELLIPSIS);
  assert.equal(show('a'.repeat(158) + '\t\n  bcd'), 'a'.repeat(158) + ELLIPSIS);
  assert.equal(show('\u{202e}'.repeat(50) + 'a'.repeat(160)), 'a'.repeat(160));
});

test('the 160 code point limit keeps whole emoji', () => {
  const long = show('\u{1f9f0}'.repeat(161));
  assert.equal(long, '\u{1f9f0}'.repeat(159) + ELLIPSIS);
  assert.equal(Array.from(long).length, 160);
});
