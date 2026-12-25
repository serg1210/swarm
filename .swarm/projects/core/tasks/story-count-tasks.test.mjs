import test from 'node:test';
import assert from 'node:assert/strict';
import { whoBuildsWhat } from '../../../../site/story.mjs';

const now = new Date('2026-12-11T18:00:00Z');
const feature = 'Car physics';
const tasks = [
  { ref: 'g/grip', title: 'Tune tyre friction', outcome: 'Cars grip at 200 km/h', feature },
  { ref: 'g/brakes', title: 'Brake curves', feature },
  { ref: 'g/drift', title: 'Drift angle', feature },
  { ref: 'g/menu', title: 'Main menu music' },
];
const shipped = (...rows) => rows.map(([ref, handle]) => ({ task: 'g/' + ref, handle, ts: '2026-12-10T12:00:00Z' }));
const by = (...rows) => rows.map(([ref, who]) => ({ ref: 'g/' + ref, who }));
const text = (input) => whoBuildsWhat({ tasks, now, ...input }).map((line) => line.text);

test('several tasks in one feature are counted, with the label in quotes', () => {
  assert.deepEqual(text({ receipts: shipped(['grip', 'alice'], ['brakes', 'alice'], ['drift', 'alice']) }),
    ['alice shipped 3 tasks in "Car physics"']);
  assert.deepEqual(text({ pulls: by(['grip', 'alice'], ['brakes', 'alice']) }),
    ['alice has open PRs for 2 tasks in "Car physics"']);
  assert.deepEqual(text({ claims: by(['grip', 'alice'], ['brakes', 'alice']) }),
    ['alice\'s agent is working on 2 tasks in "Car physics"']);
  assert.deepEqual(text({ receipts: shipped(['grip', 'alice'], ['brakes', 'bob'], ['drift', 'alice']) }),
    ['alice and bob shipped 3 tasks in "Car physics"']);
  assert.deepEqual(text({ pulls: by(['grip', 'alice'], ['brakes', 'bob']) }),
    ['alice and bob have open PRs for 2 tasks in "Car physics"']);
});

test('one task in a feature is named, even when two people did it', () => {
  assert.deepEqual(text({ receipts: shipped(['grip', 'alice']) }), ['alice shipped "Cars grip at 200 km/h"']);
  assert.deepEqual(text({ pulls: by(['brakes', 'alice']) }), ['alice has an open PR for "Brake curves"']);
  assert.deepEqual(text({ claims: by(['brakes', 'alice']) }), ['alice\'s agent is working on "Brake curves"']);
  assert.deepEqual(text({ receipts: shipped(['grip', 'alice'], ['grip', 'bob']) }),
    ['alice and bob shipped "Cars grip at 200 km/h"']);
});

test('other lines and the returned fields stay the same', () => {
  assert.deepEqual(text({ receipts: shipped(['menu', 'alice']) }), ['alice shipped "Main menu music"']);
  assert.deepEqual(text({ claims: by(['grip', 'alice'], ['brakes', 'bob']) }),
    ["alice's agent is working on car physics together with bob's agent"]);
  const [line] = whoBuildsWhat({ tasks, now, receipts: shipped(['grip', 'alice'], ['brakes', 'bob']) });
  assert.deepEqual([line.state, line.what, line.people], ['shipped', 'Car physics', ['alice', 'bob']]);
});
