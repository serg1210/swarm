import test from 'node:test';
import assert from 'node:assert/strict';
import { publicTasks } from '../../../../src/catalog-tasks.mjs';

test('public task titles fit on one line and keep entire Unicode code points', () => {
  const task = title => Object.freeze({ ref: 'core/small', title, state: 'open', size: 'S' });
  const show = title => publicTasks('core', [task(title)])[0]?.title;
  assert.equal(show('  Fix\n   setup\tguide  '), 'Fix setup guide');
  assert.equal(show(' \n\t '), undefined);
  assert.equal(show('🧰'.repeat(160)), '🧰'.repeat(160));
  assert.equal(show('🧰'.repeat(161)), '🧰'.repeat(159) + '…');
});
