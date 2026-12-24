import test from 'node:test';
import assert from 'node:assert/strict';
import { starterCandidates } from '../../../../src/starter-replenish.mjs';

test('reports and proposals do not consume the suggestion limit', () => {
  const row = (number, title) => ({ number, title, state: 'open', locked: false, assignees: [], labels: [{ name: 'help wanted' }] });
  const rows = [row(1,' [Pilot] first task'), row(2,'[PROJECT] owner/name'), row(3,'[swarm] core/a'),
    row(4,'Improve [pilot] documentation'), row(5,'Fix an onboarding link'), row(6,'Test the timer')];
  assert.deepEqual(starterCandidates(Object.freeze(rows), [5], 2), [4, 6]);
});
