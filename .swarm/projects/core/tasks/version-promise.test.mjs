import test from 'node:test';
import assert from 'node:assert/strict';
import { freezePromise, promiseStatus, movePromise, promisesKept } from '../../../../src/promise.mjs';
import { roadmap } from '../../../../src/milestones.mjs';
import { lintRepo } from '../../../../src/lint.mjs';
import { forecast } from '../../../../site/forecast.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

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

const project = (m2 = {}) => ({
  tasks: [
    { id: 'a', ref: 'core/a', size: 'S' }, { id: 'b', ref: 'core/b', size: 'S' },
    { id: 'c', ref: 'core/c', size: 'M' }, { id: 'd', ref: 'core/d', size: 'S' }, { id: 'e', ref: 'core/e', size: 'S' },
  ],
  milestones: [
    { id: '1.0', title: 'v1.0', benefit: 'x', tasks: ['a', 'b'] },
    { id: '1.1', title: 'v1.1', benefit: 'y', tasks: ['c', 'd'], opened: '2026-12-12T00:00:00Z', ...m2 },
    { id: '1.2', title: 'v1.2', benefit: 'z', tasks: ['e'], opened: '2026-12-12T00:00:00Z' },
  ],
});
const history = [
  { ref: 'core/z1', size: 'S', mergedAt: '2026-12-11T10:00:00Z' },
  { ref: 'core/z2', size: 'S', mergedAt: '2026-12-11T14:00:00Z' },
  { ref: 'core/z3', size: 'S', mergedAt: '2026-12-11T18:00:00Z' },
  { ref: 'core/a', size: 'S', mergedAt: '2026-12-12T02:00:00Z' },
  { ref: 'core/b', size: 'S', mergedAt: '2026-12-12T05:00:00Z' },
  { ref: 'core/c', size: 'M', mergedAt: '2026-12-12T08:00:00Z' },
];
const OPENED = '2026-12-12T05:00:00.000Z';
const expected = () => {
  const f = forecast({ tasks: [{ ref: 'core/c', size: 'M', state: 'open' }, { ref: 'core/d', size: 'S', state: 'open' }], history: history.filter((h) => h.mergedAt <= '2026-12-12T05:00:00Z'), now: new Date(OPENED) });
  return new Date(Date.parse(OPENED) + f.conservative * H).toISOString();
};
const states = (done) => (t) => (done.includes(t.id) ? 'done' : 'open');

test('a version opens when the one before it completes, and its promise is fixed from that moment', () => {
  const plan = roadmap(project(), { state: states(['a', 'b', 'c']), history, now: new Date('2026-12-12T10:00:00Z') });
  const [first, second, third] = plan.milestones;
  assert.equal('promise' in first, false, 'no opened date, no promise');
  assert.equal(second.promise.openedAt, OPENED, 'opened is earlier than the previous version completing');
  assert.equal(second.promise.promiseAt, expected());
  assert.equal(second.promise.basis, 'forecast');
  assert.ok(['ahead', 'on-track', 'at-risk'].includes(second.promise.status));
  assert.equal('promise' in third, false, 'not open while the version before it is unfinished');
  const later = roadmap(project(), { state: states(['a', 'b', 'c']), history: [...history, { ref: 'core/q', size: 'S', mergedAt: '2026-12-12T09:00:00Z' }], now: new Date('2026-12-12T11:00:00Z') });
  assert.equal(later.milestones[1].promise.promiseAt, expected(), 'later merges never move a promise');
});

test('promises read signed receipt times, so pull request merge times cannot move them', () => {
  const shifted = history.map((h) => ({ ...h, mergedAt: h.mergedAt.replace('2026-12-12', '2026-12-13') }));
  const p = roadmap(project(), { state: states(['a', 'b', 'c']), history: shifted, promiseHistory: history, now: new Date('2026-12-13T10:00:00Z') }).milestones[1].promise;
  assert.equal(p.openedAt, OPENED);
  assert.equal(p.promiseAt, expected());
});

test('a shipped version reports its margin', () => {
  const done = [...history, { ref: 'core/d', size: 'S', mergedAt: '2026-12-12T09:00:00Z' }];
  const p = roadmap(project(), { state: states(['a', 'b', 'c', 'd']), history: done, now: new Date('2026-12-13T00:00:00Z') }).milestones[1].promise;
  assert.equal(p.shippedAt, '2026-12-12T09:00:00Z');
  assert.ok(['early', 'on-time', 'late'].includes(p.status));
  assert.equal(p.marginHours, (Date.parse(p.promiseAt) - Date.parse('2026-12-12T09:00:00Z')) / H);
});

test('a maintainer move is kept with its reason', () => {
  const move = { promiseAt: '2026-12-30T00:00:00.000Z', reason: 'Scope added: digest', at: '2026-12-12T09:00:00Z' };
  const p = roadmap(project({ promise: move }), { state: states(['a', 'b']), history, now: new Date('2026-12-12T10:00:00Z') }).milestones[1].promise;
  assert.equal(p.promiseAt, move.promiseAt);
  assert.deepEqual(p.moves, [{ from: expected(), to: move.promiseAt, reason: move.reason, at: move.at }]);
});

test('an opened date later than the previous version wins', () => {
  const p = roadmap(project({ opened: '2026-12-12T07:00:00Z' }), { state: states(['a', 'b']), history, now: new Date('2026-12-12T10:00:00Z') }).milestones[1].promise;
  assert.equal(p.openedAt, '2026-12-12T07:00:00.000Z');
});

function lintMilestone(extra) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-promise-'));
  const dir = path.join(root, '.swarm', 'projects', 'p');
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify({ name: 'P', paths: ['src/**'], verify: [{ name: 't', run: 'true' }], milestones: [{ id: 'm', benefit: 'Something', tasks: ['a'], ...extra }] }));
  fs.writeFileSync(path.join(dir, 'tasks', 'a.md'), '---\ntitle: "A"\nsize: "S"\n---\nDo it.\n');
  return lintRepo(root).map((p) => p.problem);
}

test('lint checks opened and promise', () => {
  assert.deepEqual(lintMilestone({ opened: '2026-12-12', promise: { promiseAt: '2026-12-20T00:00:00Z', reason: 'Scope added', at: '2026-12-13T00:00:00Z' } }), []);
  assert.ok(lintMilestone({ opened: 'next week' }).includes('milestone "m": opened must be an ISO date'));
  assert.ok(lintMilestone({ promise: { promiseAt: '2026-12-20T00:00:00Z', at: '2026-12-13T00:00:00Z' } }).includes('milestone "m": promise needs promiseAt, at and a reason'));
  assert.ok(lintMilestone({ promise: { promiseAt: 'soon', reason: 'x', at: '2026-12-13T00:00:00Z' } }).includes('milestone "m": promise needs promiseAt, at and a reason'));
});
