import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { deliveryProblem, deliveryState, changedContract } from '../src/delivery.mjs';
import { completedTasks } from '../src/project.mjs';
import { projectSummaries } from '../src/cli.mjs';
import { lintRepo } from '../src/lint.mjs';
import { buildStats, renderStats, statsHtml } from '../src/stats.mjs';

const url = 'https://demo.example/app', evaluator = 'Reviewer', build = 'v1.0+7';
const now = new Date('2026-12-13T18:00Z');
const openedAt = '2026-12-10T12:00Z', targetAt = '2026-12-12T12:00Z', verifiedAt = '2026-12-13T12:00Z';
const scenarios = ['Choose project', 'Claim a task', 'Find a signed result'];
const verification = { url, evaluator, build, verifiedAt, evidence: 'https://demo.example/report',
  results: scenarios.map(scenario => ({ scenario, build, passed: true })) };
const delivery = { url, audience: 'Volunteers', evaluator, scenarios, openedAt, targetAt, verification };
const spec = { id: 'v1', benefit: 'Follow one contribution', tasks: ['one'], delivery };
const finished = { tasks: [{ ref: 'demo/one' }], complete: true };

test('availability requires three matching passes, a completed scope, and a current attestation', () => {
  const state = (v, m = finished) => deliveryState({ ...spec, delivery: { ...delivery, verification: v } }, m, now)?.state;
  assert.equal(state(verification), 'available');
  assert.equal(state(verification, { ...finished, complete: false }), 'pending');
  assert.equal(state(verification, { ...finished, tasks: [] }), 'pending');
  assert.equal(state(undefined), 'pending');
  assert.equal(state({ ...verification, verifiedAt: '2027-01-01T00:00Z' }), 'pending');
  assert.equal(state({ ...verification, expiresAt: now.toISOString() }), 'withdrawn');
  const results = structuredClone(verification.results);
  results[2].passed = false;
  assert.equal(state({ ...verification, results }), 'pending');
  results[2].build = 'another';
  assert.equal(state({ ...verification, results }), undefined);
  for (const bad of [{ build: '' }, { evaluator: 'other' }, { url: url + '/other' }, { evidence: 'https://a:b@example.org/' },
    { results: Array(3).fill(verification.results[0]) }, { verifiedAt: '2026-02-30T12:00Z' }]) {
    assert.equal(state({ ...verification, ...bad }), undefined);
  }
  assert.ok(deliveryProblem({ ...spec, delivery: { ...delivery, scenarios: ['a', 'b', 'a'] } }));
  const removed = deliveryState({ ...spec, delivery: { ...delivery, withdrawn: true } }, finished, now);
  assert.equal(removed.state, 'withdrawn');
  assert.equal(removed.url, undefined);
});

test('the trusted comparison permits withdrawal or new evidence but rejects rewritten outcomes', () => {
  const projects = m => [{ id: 'demo', milestones: [m] }];
  const base = projects(spec);
  assert.equal(changedContract(base, projects({ ...spec, delivery: { ...delivery, withdrawn: true } })), null);
  assert.ok(changedContract(base, []));
  for (const change of [{ targetAt: verifiedAt }, { scenarios: [...scenarios].reverse() }, { audience: 'Other' }]) {
    assert.match(changedContract(base, projects({ ...spec, delivery: { ...delivery, ...change } })), /demo\/v1/);
  }
});

test('a maintainer completion stays out of volunteer totals and the outcome remains visible after the last task', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-outcome-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, '.swarm/projects/demo');
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify({ name: 'Demo', paths: ['src/**'],
    verify: [{ name: 'check', run: 'true' }], milestones: [spec] }));
  fs.writeFileSync(path.join(dir, 'tasks/one.md'), '---\ntitle: Test\nstatus: blocked\ndeliveredBy: maintainer\n---\nTest this.\n');
  assert.ok(lintRepo(root).some(x => x.problem.includes('pinned task')));
  assert.equal(completedTasks(root, 'demo').size, 0);
  fs.writeFileSync(path.join(dir, 'tasks/one.test.mjs'), 'import "node:test";');
  assert.deepEqual(lintRepo(root), []);
  const projects = projectSummaries(root, [], { now });
  assert.equal(projects[0].tasks[0].deliveredBy, 'maintainer');
  assert.equal(projects[0].milestone, null);
  assert.deepEqual(projects[0].promises, { kept: 0, shipped: 1 });
  const stats = buildStats({ projects, board: { workers: [], byWorker: {} }, now });
  assert.equal(stats.totals.tasks, 0);
  assert.equal(stats.projects[0].deliveries[0].marginHours, -24);
  for (const output of [renderStats(stats), statsHtml(stats)]) {
    for (const s of [targetAt, verifiedAt, url]) assert.ok(output.includes(s));
  }
});
