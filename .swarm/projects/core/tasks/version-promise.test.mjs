import test from 'node:test';
import assert from 'node:assert/strict';
import { freezePromise, promiseStatus, movePromise, promisesKept } from '../../../../src/promise.mjs';
import { ALWAYS_PROTECTED } from '../../../../src/project.mjs';
import { roadmap } from '../../../../src/milestones.mjs';

const H = 3_600_000;
const at = (iso, hours) => new Date(Date.parse(iso) + hours * H).toISOString();
const OPEN = '2026-12-12T00:00:00.000Z';

test('freezePromise uses the 85% forecast, then effort, then gives up', () => {
  assert.deepEqual(freezePromise({ id: '1.0', openedAt: OPEN, forecast: { likely: 40, conservative: 96 } }),
    { id: '1.0', openedAt: OPEN, promiseAt: at(OPEN, 96), basis: 'forecast', moves: [] });
  assert.deepEqual(freezePromise({ id: '1.0', openedAt: new Date(OPEN), forecast: { likely: null, conservative: null }, effortHours: 36 }),
    { id: '1.0', openedAt: OPEN, promiseAt: at(OPEN, 36), basis: 'effort', moves: [] });
  assert.equal(freezePromise({ id: '1.0', openedAt: OPEN, forecast: null }), null);
  assert.equal(freezePromise({ id: '1.0', openedAt: OPEN, forecast: { conservative: -1 }, effortHours: NaN }), null);
});

test('promiseStatus before shipping', () => {
  const promiseAt = at(OPEN, 100);
  assert.deepEqual(promiseStatus({ promiseAt, likelyHours: 50, now: OPEN }), { status: 'ahead', marginHours: 50 });
  assert.deepEqual(promiseStatus({ promiseAt, likelyHours: 95, now: OPEN }), { status: 'on-track', marginHours: 5 });
  assert.deepEqual(promiseStatus({ promiseAt, likelyHours: 110, now: OPEN }), { status: 'at-risk', marginHours: -10 });
  assert.deepEqual(promiseStatus({ promiseAt, likelyHours: null, now: OPEN }), { status: 'unknown', marginHours: null });
});

test('promiseStatus after shipping', () => {
  const promiseAt = at(OPEN, 100);
  assert.deepEqual(promiseStatus({ promiseAt, shippedAt: at(OPEN, 20), now: at(OPEN, 500) }), { status: 'early', marginHours: 80 });
  assert.deepEqual(promiseStatus({ promiseAt, shippedAt: at(OPEN, 95), now: at(OPEN, 500) }), { status: 'on-time', marginHours: 5 });
  assert.deepEqual(promiseStatus({ promiseAt, shippedAt: at(OPEN, 103), now: at(OPEN, 500) }), { status: 'late', marginHours: -3 });
});

test('a promise moves only with a reason, and the move is kept', () => {
  const record = freezePromise({ id: '1.0', openedAt: OPEN, forecast: { conservative: 96 } });
  const moved = movePromise(record, { promiseAt: at(OPEN, 120), reason: 'Scope added: release notes', at: at(OPEN, 10) });
  assert.equal(moved.promiseAt, at(OPEN, 120));
  assert.deepEqual(moved.moves, [{ from: at(OPEN, 96), to: at(OPEN, 120), reason: 'Scope added: release notes', at: at(OPEN, 10) }]);
  assert.equal(record.promiseAt, at(OPEN, 96), 'the input is not changed');
  assert.equal(record.moves.length, 0);
  assert.throws(() => movePromise(record, { promiseAt: at(OPEN, 120), reason: '  ', at: OPEN }), TypeError);
  assert.throws(() => movePromise(record, { promiseAt: at(OPEN, 120), at: OPEN }), TypeError);
});

test('promisesKept counts shipped versions only', () => {
  assert.deepEqual(promisesKept([
    { promiseAt: at(OPEN, 10), shippedAt: at(OPEN, 5) },
    { promiseAt: at(OPEN, 10), shippedAt: at(OPEN, 10) },
    { promiseAt: at(OPEN, 10), shippedAt: at(OPEN, 11) },
    { promiseAt: at(OPEN, 10) },
  ]), { kept: 2, shipped: 3 });
  assert.deepEqual(promisesKept([]), { kept: 0, shipped: 0 });
});

test('promises are protected from contributions', () => {
  assert.ok(ALWAYS_PROTECTED.includes('.swarm/versions/**'));
});

test('roadmap attaches promises to the milestones that have one', () => {
  const now = new Date(at(OPEN, 24));
  const project = {
    tasks: [{ id: 'a', ref: 'core/a', size: 'S' }, { id: 'b', ref: 'core/b', size: 'S' }, { id: 'c', ref: 'core/c', size: 'M' }],
    milestones: [{ id: '1.0', title: 'v1.0', benefit: 'x', tasks: ['a', 'b'] }, { id: '1.1', title: 'v1.1', benefit: 'y', tasks: ['c'] }],
  };
  const history = [{ ref: 'core/a', size: 'S', mergedAt: at(OPEN, 2) }, { ref: 'core/z', size: 'S', mergedAt: at(OPEN, 3) }];
  const promises = { '1.0': { id: '1.0', openedAt: OPEN, promiseAt: at(OPEN, 200), basis: 'forecast', moves: [] } };
  const plan = roadmap(project, { state: (t) => (t.id === 'a' ? 'done' : 'open'), history, now, promises });
  const [first, second] = plan.milestones;
  assert.equal(first.promise.promiseAt, at(OPEN, 200));
  assert.equal(first.promise.basis, 'forecast');
  assert.ok(['ahead', 'on-track', 'at-risk'].includes(first.promise.status));
  assert.equal(typeof first.promise.marginHours, 'number');
  assert.equal('promise' in second, false);
  const without = roadmap(project, { state: (t) => (t.id === 'a' ? 'done' : 'open'), history, now });
  assert.equal('promise' in without.milestones[0], false);
});
