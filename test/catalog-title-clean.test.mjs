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
  assert.equal(show('a\x00b\x1bc\x85d'), 'abc d'); // U+0085 is a line break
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

test('joiners stay where a script or an emoji sequence needs them', () => {
  const persian = 'Translate \u{645}\u{6cc}\u{200c}\u{62e}\u{648}\u{627}\u{647}\u{645}'; // "می\u200cخواهم"
  assert.equal(show(persian), persian);
  const devanagari = 'Fix \u{915}\u{94d}\u{200d}\u{937} rendering'; // half-form ka + ssa
  assert.equal(show(devanagari), devanagari);
  const family = 'Add \u{1f468}\u{200d}\u{1f469}\u{200d}\u{1f467} icon';
  assert.equal(show(family), family);
  const flag = 'Use \u{1f3f3}\u{fe0f}\u{200d}\u{1f308}';
  assert.equal(show(flag), flag);
  const coder = '\u{1f9d1}\u{1f3fd}\u{200d}\u{1f4bb} docs';
  assert.equal(show(coder), coder);
});

test('joiners are removed where they only hide a spoof', () => {
  assert.equal(show('Pay pay\u{200d}pal invoice'), 'Pay paypal invoice');
  assert.equal(show('go\u{200c}ogle'), 'google');
  assert.equal(show('\u{200d}\u{645}\u{6cc}\u{200c}'), '\u{645}\u{6cc}');
  assert.equal(show('\u{645}\u{6cc}\u{200c}\u{200c}\u{62e}'), '\u{645}\u{6cc}\u{62e}');
  assert.equal(show('a\u{200d}\u{645}'), 'a\u{645}');
  assert.equal(show('\u{1f468}\u{200d} x'), '\u{1f468} x');
});

test('soft hyphens, Arabic letter marks and blank-looking letters are removed', () => {
  assert.equal(show('Re\u{ad}fac\u{61c}tor'), 'Refactor');
  assert.equal(show('\u{3164}\u{2800}'), undefined);
  assert.equal(show('Fix\u{3164}\u{2800}setup'), 'Fixsetup');
});

test('a joiner right after a virama stays at the end of a word', () => {
  const malayalam = '\u{d05}\u{d35}\u{d28}\u{d4d}\u{200d} \u{d35}\u{d28}\u{d4d}\u{200d}'; // "അവന്\u200d വന്\u200d", old-style chillu
  assert.equal(show(malayalam), malayalam);
  const bengali = '\u{9b8}\u{9ce}\u{9a4}\u{9cd}\u{200d}'; // khanda ta written with virama + ZWJ
  assert.equal(show(bengali), bengali);
});

test('a joiner between two different scripts is removed', () => {
  assert.equal(show('\u{915}\u{200d}\u{645}'), '\u{915}\u{645}');
  assert.equal(show('\u{645}\u{200c}\u{915}'), '\u{645}\u{915}');
  assert.equal(show('\u{915}\u{200c}\u{916}'), '\u{915}\u{200c}\u{916}');
});

test('the 160 cut never splits an emoji sequence', () => {
  const family = '\u{1f468}\u{200d}\u{1f469}\u{200d}\u{1f467}';
  const title = 'a'.repeat(156) + family;
  const shown = show(title);
  assert.equal(shown, 'a'.repeat(156) + ELLIPSIS);
  assert.ok(!/\u{200d}/u.test(shown));
  assert.ok(Array.from(show('a'.repeat(150) + family.repeat(3))).length <= 160);
  assert.equal(show('a'.repeat(150) + family.repeat(3)), 'a'.repeat(150) + family + ELLIPSIS);
});
