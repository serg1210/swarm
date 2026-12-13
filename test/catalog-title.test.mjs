import test from 'node:test';
import assert from 'node:assert/strict';
import { publicTasks } from '../src/catalog-tasks.mjs';

const task = (title, extra = {}) => Object.freeze({ ref: 'core/small', title, state: 'open', size: 'S', ...extra });
const show = title => publicTasks('core', [task(title)])[0]?.title;

test('catalog titles fold whitespace and skip blank titles', () => {
  assert.equal(show('  Fix\n   setup\tguide  '), 'Fix setup guide');
  assert.equal(show(' \n\t '), undefined);
  assert.equal(show(''), undefined);
});

test('catalog titles keep at most 160 code points without splitting surrogate pairs', () => {
  assert.equal(show('a'.repeat(160)), 'a'.repeat(160));
  assert.equal(show('a'.repeat(161)), 'a'.repeat(159) + '…');
  assert.equal(show('🧰'.repeat(160)), '🧰'.repeat(160));
  const long = show('🧰'.repeat(200));
  assert.equal(long, '🧰'.repeat(159) + '…');
  assert.equal(Array.from(long).length, 160);
  assert.equal(show(' x'.repeat(100)), 'x '.repeat(79) + 'x…');
});

test('catalog titles leave the source untouched and keep the done state', () => {
  const source = { ref: 'core/small', title: '  Long\n\ntitle  ', state: 'open', size: 'S' };
  const rows = publicTasks('core', [source, { ...source, state: 'done' }, { ...source, state: 'open' }]);
  assert.deepEqual(rows, [{ ref: 'core/small', title: 'Long title', size: 'S', state: 'done' }]);
  assert.equal(source.title, '  Long\n\ntitle  ');
});
