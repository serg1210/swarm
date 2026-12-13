import test from 'node:test';
import assert from 'node:assert/strict';
import { isoDate, promiseStatus } from '../src/promise.mjs';
import { roadmap } from '../src/milestones.mjs';

const H = 3_600_000;
const OPEN = '2026-12-12T00:00:00.000Z';
const at = (hours) => new Date(Date.parse(OPEN) + hours * H).toISOString();

test('promise status boundaries', () => {
  assert.equal(promiseStatus({ promiseAt: at(100), likelyHours: 88, now: OPEN }).status, 'on-track');
  assert.equal(promiseStatus({ promiseAt: at(100), likelyHours: 100, now: OPEN }).status, 'on-track');
  assert.equal(promiseStatus({ promiseAt: at(100), shippedAt: at(88), now: OPEN }).status, 'on-time');
  assert.equal(promiseStatus({ promiseAt: at(100), shippedAt: at(100) }).status, 'on-time');
});

test('a milestone without a usable opened date or pace gets no promise', () => {
  const project = (opened) => ({
    tasks: [{ id: 'a', ref: 'p/a', size: 'S' }],
    milestones: [{ id: '1', benefit: 'x', tasks: ['a'], opened }],
  });
  const history = [{ ref: 'p/z', size: 'S', mergedAt: '2026-12-11T00:00:00Z' }];
  const opts = { state: () => 'open', history, now: new Date('2026-12-12T10:00:00Z') };
  assert.equal('promise' in roadmap(project(undefined), opts).milestones[0], false);
  assert.equal('promise' in roadmap(project('next week'), opts).milestones[0], false);
  assert.equal('promise' in roadmap(project(OPEN), { ...opts, history: [] }).milestones[0], false, 'no pace, no promise');
  assert.equal(roadmap(project(OPEN), opts).milestones[0].promise.basis, 'forecast');
});

test('a complete milestone with no receipt for its tasks has an unknown status, not at-risk', () => {
  const project = { tasks: [{ id: 'a', ref: 'p/a', size: 'S' }], milestones: [{ id: '1', benefit: 'x', tasks: ['a'], opened: OPEN }] };
  const history = [{ ref: 'p/z', size: 'S', mergedAt: '2026-12-11T00:00:00Z' }];
  const p = roadmap(project, { state: () => 'done', history, now: new Date('2026-12-20T00:00:00Z') }).milestones[0].promise;
  assert.deepEqual([p.status, p.marginHours, 'shippedAt' in p], ['unknown', null, false]);
});

test('a malformed promise move is skipped and never gives a NaN margin', () => {
  const project = (promise) => ({ tasks: [{ id: 'a', ref: 'p/a', size: 'S' }], milestones: [{ id: '1', benefit: 'x', tasks: ['a'], opened: OPEN, promise }] });
  const opts = { state: () => 'open', history: [{ ref: 'p/z', size: 'S', mergedAt: '2026-12-11T00:00:00Z' }], now: new Date('2026-12-12T10:00:00Z') };
  for (const move of [{ promiseAt: at(500), at: OPEN, reason: ' ' }, { promiseAt: 'soon', at: OPEN, reason: 'scope' }]) {
    const p = roadmap(project(move), opts).milestones[0].promise;
    assert.deepEqual(p.moves, []);
    assert.ok(Number.isFinite(p.marginHours));
  }
  assert.equal(roadmap(project({ promiseAt: '2027-01-01', at: OPEN, reason: 'scope' }), opts).milestones[0].promise.promiseAt, '2027-01-01');
});

test('dates: a real calendar day, or a date-time with Z or an offset', () => {
  for (const ok of ['2026-12-01', '2024-02-29', '2026-12-01T10:00Z', '2026-12-01T10:00:00.000Z', '2026-12-01T10:00:00+02:00']) assert.ok(isoDate(ok), ok);
  for (const bad of ['2026-02-30', '2026-13-01', '2026-12-01T10:00:00', '2026-12-01 10:00Z', '2026-12-01junk', 20261201, undefined]) assert.ok(!isoDate(bad), String(bad));
});
