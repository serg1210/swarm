import test from 'node:test';
import assert from 'node:assert/strict';
import { promiseStatus } from '../src/promise.mjs';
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
