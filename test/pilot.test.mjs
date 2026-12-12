import test from 'node:test';
import assert from 'node:assert/strict';
import { pilotPlan, pilotScore, renderPilot } from '../src/pilot.mjs';

const row = (ref, state = 'open') => ({
  project: { verify: [{ name: 'unit', run: 'npm test' }], protect: ['private/**'] },
  task: { ref, title: 'Task', size: 'S', paths: ['src/**'], verify: [] }, state, claims: [],
});

test('a pilot gives different people different preview commands and excludes busy work', () => {
  const rows = ['done', 'claimed', 'unpublished', 'draft', 'blocked', 'stuck'].map(state => row('p/' + state, state));
  const invalid = [[], [' '], ['private/**']].map(paths => {
    const r = row('p/nope');
    r.task.paths = paths;
    return r;
  });
  const plan = pilotPlan('owner/demo', [...rows, ...invalid, { ...row('p/taken'), claims: [{ submitted: true }] }, row('p/a'), row('p/a')]);
  assert.equal(plan.shortage, 4);
  assert.equal(plan.tasks.length, 1);
  assert.equal(plan.tasks[0].preview, 'npx github:serg1210/swarm first --repo owner/demo --task p/a');
  assert.doesNotMatch(renderPilot(plan), /--start/);
  const backlog = [...'abcdef'].map(id => row('p/' + id));
  backlog[5].task.feature = 'First contribution';
  const short = pilotPlan('owner/demo', backlog);
  assert.equal(short.tasks.length, 5);
  assert.equal(short.tasks[0].task, 'p/f');
});

test('count each volunteer and CI-confirmed PR once, omitting missing times', () => {
  const score = attempts => pilotScore({ attempts, adoptions: [] });
  const data = [1, 2, 3, 4, 5].map(slot => ({ slot, unaided: slot < 5, ...(slot <= 3 ? { verifiedPR: 'https://github.com/a/b/pull/' + slot, startedAt: '2026-01-01T00:00:00Z', verifiedPrAt: '2026-01-01T00:06:00Z' } : {}) }));
  data[0].minutes = 7;
  data[2].minutes = 12;
  assert.deepEqual(score(data), { reports: 5, unaided: 4, verified: 3, timed: 2, medianMinutes: 9.5, targetMet: true });
  assert.equal(score(data.slice(0, 4)).targetMet, false);
  assert.equal(score([]).medianMinutes, null);
  assert.throws(() => score([{ ...data[0], verifiedPrAt: '2026-02-30T00:00:00Z' }]), /UTC/);
  assert.throws(() => score([data[0], data[0]]), /different number/);
  assert.throws(() => score([data[0], { ...data[0], slot: 2 }]), /different canonical/);
  assert.throws(() => score([{ ...data[4], minutes: 0 }]), /Minutes/);
});
