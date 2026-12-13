import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStatus } from '../../../../src/status.mjs';

const NOW = Date.parse('2026-12-12T20:00:00Z');
const ago = (min) => new Date(NOW - min * 60000).toISOString();

const deepFreeze = (o) => {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
};

function input(over = {}) {
  return deepFreeze({
    now: NOW,
    claimTtlMinutes: 90,
    tasks: [
      { project: 'core', id: 'open-one', title: 'An open task', milestone: '1.0', state: 'open' },
      { project: 'core', id: 'busy', title: 'Being worked on', milestone: '1.0', state: 'claimed' },
      { project: 'core', id: 'quiet', title: 'Claimed, no recent signal', milestone: '1.0', state: 'claimed' },
      { project: 'core', id: 'lapsed', title: 'Claim ran out', milestone: '1.0', state: 'claimed' },
      { project: 'core', id: 'submitted', title: 'Waiting for review', milestone: '1.0', state: 'claimed' },
      { project: 'core', id: 'parked', title: 'Rejected too often', state: 'parked' },
      { project: 'core', id: 'fresh-done', title: 'Merged this morning', milestone: '1.0', state: 'done', mergedAt: ago(120) },
      { project: 'core', id: 'old-done', title: 'Merged last week', state: 'done', mergedAt: ago(60 * 24 * 7) },
      { project: 'core', id: 'from-issue', title: 'Built from issue 50', state: 'open', sourceIssue: 50 },
    ],
    claims: [
      { task: 'core/busy', worker: 'w1', agent: 'claude', at: ago(20), heartbeat: ago(3), step: 'Running check: unit-tests', plan: 'Add the board command' },
      { task: 'core/quiet', worker: 'w2', agent: 'codex', at: ago(40), heartbeat: ago(30) },
      { task: 'core/lapsed', worker: 'w3', agent: 'codex', at: ago(120), heartbeat: ago(100) },
      { task: 'core/submitted', worker: 'w4', agent: 'claude', at: ago(30), heartbeat: ago(10) },
    ],
    pulls: [
      { number: 201, title: '[swarm] core/submitted: Waiting for review', state: 'open', draft: false, created_at: ago(9), updated_at: ago(9),
        checks: 'success', review: 'required', addedTaskFiles: [], body: '' },
      { number: 202, title: 'Wire project selection', state: 'open', draft: false, created_at: ago(300), updated_at: ago(5),
        checks: 'success', review: 'required', addedTaskFiles: [], body: 'Closes #51' },
      { number: 203, title: 'Fix rate limits', state: 'open', draft: false, created_at: ago(60), updated_at: ago(15),
        checks: 'failure', review: 'none', addedTaskFiles: [], body: '' },
      { number: 204, title: 'Queue launch tasks', state: 'open', draft: false, created_at: ago(200), updated_at: ago(50),
        checks: 'success', review: 'approved',
        addedTaskFiles: ['.swarm/projects/core/tasks/q-one.md', '.swarm/projects/core/tasks/q-two.md', '.swarm/projects/core/tasks/q-one.test.mjs', '.swarm/projects/core/tasks/open-one.md'],
        body: '' },
      { number: 205, title: 'Draft idea', state: 'open', draft: true, created_at: ago(30), updated_at: ago(2), checks: 'pending', review: 'none', addedTaskFiles: [], body: '' },
      { number: 190, title: 'Shipped fix', state: 'closed', draft: false, merged_at: ago(180), created_at: ago(600), updated_at: ago(180), checks: 'success', review: 'approved', addedTaskFiles: [], body: '' },
      { number: 150, title: 'Old shipped fix', state: 'closed', draft: false, merged_at: ago(60 * 30), created_at: ago(60 * 40), updated_at: ago(60 * 30), checks: 'success', review: 'approved', addedTaskFiles: [], body: '' },
      { number: 191, title: 'Abandoned', state: 'closed', draft: false, merged_at: null, created_at: ago(400), updated_at: ago(100), checks: 'success', review: 'none', addedTaskFiles: [], body: '' },
    ],
    issues: [
      { number: 50, title: 'Linked by a task', kind: 'other', updated_at: ago(500) },
      { number: 51, title: 'Linked by a pull request', kind: 'other', updated_at: ago(500) },
      { number: 52, title: 'Submit a project from the website', kind: 'other', updated_at: ago(400) },
      { number: 96, title: '[swarm] core/busy: Being worked on', kind: 'task-log', updated_at: ago(3) },
      { number: 120, title: 'Live agent check-ins', kind: 'checkins', updated_at: ago(1) },
    ],
    checkins: [
      { session: 's1', agent: 'codex', project: 'core', phase: 'coding', at: ago(4), pr: 202, note: 'Wiring the project picker' },
      { session: 's1', agent: 'codex', project: 'core', phase: 'coding', at: ago(4), pr: 202, note: 'Wiring the project picker' },
      { session: 's2', agent: 'claude', project: 'core', phase: 'testing', at: ago(40) },
      { session: 's3', agent: 'claude', project: 'core', phase: 'stopped', at: ago(2) },
      { session: 's4', agent: 'claude', project: 'gtm', phase: 'reviewing', at: ago(1) },
    ],
    ...over,
  });
}

const byKey = (r) => Object.fromEntries(r.items.map((i) => [i.key, i]));
const keysIn = (r, section) => r.items.filter((i) => i.section === section).map((i) => i.key);

test('every task gets the right state and section', () => {
  const items = byKey(buildStatus(input()));
  const want = {
    'task:core/open-one': ['open', 'left'],
    'task:core/busy': ['working', 'now'],
    'task:core/quiet': ['quiet', 'now'],
    'task:core/lapsed': ['open', 'left'],
    'task:core/submitted': ['in-review', 'waiting'],
    'task:core/parked': ['parked', 'waiting'],
    'task:core/fresh-done': ['merged', 'shipped'],
    'task:core/old-done': ['merged', 'done'],
  };
  for (const [key, [state, section]] of Object.entries(want)) {
    assert.ok(items[key], `missing ${key}`);
    assert.equal(items[key].kind, 'task', key);
    assert.equal(items[key].state, state, key);
    assert.equal(items[key].section, section, key);
  }
  assert.equal(items['task:core/submitted'].links.pr, 201);
  assert.equal(items['task:core/busy'].links.issue, 96);
  assert.equal(items['task:core/open-one'].milestone, '1.0');
});

test('a working task shows who, what and when', () => {
  const busy = byKey(buildStatus(input()))['task:core/busy'];
  assert.equal(busy.agent, 'claude');
  assert.equal(busy.worker, 'w1');
  assert.equal(busy.plan, 'Add the board command');
  assert.equal(busy.step, 'Running check: unit-tests');
  assert.equal(busy.updatedAt, ago(3));
  const quiet = byKey(buildStatus(input()))['task:core/quiet'];
  assert.equal(quiet.plan, null);
});

test('maintainer pull requests are items of their own', () => {
  const r = buildStatus(input());
  const items = byKey(r);
  assert.deepEqual([items['pr:202'].kind, items['pr:202'].state, items['pr:202'].section], ['change', 'needs-approval', 'waiting']);
  assert.deepEqual([items['pr:203'].state, items['pr:203'].section], ['checks-failing', 'waiting']);
  assert.deepEqual([items['pr:204'].state, items['pr:204'].section], ['ready-to-merge', 'waiting']);
  assert.deepEqual([items['pr:205'].state, items['pr:205'].section], ['working', 'now']);
  assert.deepEqual([items['pr:190'].state, items['pr:190'].section], ['merged', 'shipped']);
  assert.equal(items['pr:150'], undefined, 'merged more than 24 hours ago is not listed');
  assert.equal(items['pr:191'], undefined, 'closed without merging is not listed');
  assert.equal(items['pr:201'], undefined, 'a Swarm submission belongs to its task, not a separate item');
  assert.equal(items['pr:202'].agent, 'codex', 'an active session on a pull request names its agent');
  assert.equal(items['pr:202'].plan, 'Wiring the project picker');
});

test('task files in open pull requests are queued, not open', () => {
  const r = buildStatus(input());
  const queued = r.items.filter((i) => i.kind === 'queued-task');
  assert.deepEqual(queued.map((i) => i.key).sort(), ['queued:core/q-one', 'queued:core/q-two']);
  for (const q of queued) {
    assert.equal(q.state, 'queued');
    assert.equal(q.section, 'left');
    assert.equal(q.links.pr, 204);
  }
  assert.equal(r.summary.queued, 2);
});

test('roadmap issues with no task are missing; linked ones are not', () => {
  const r = buildStatus(input());
  assert.deepEqual(keysIn(r, 'missing'), ['issue:52']);
  const gap = byKey(r)['issue:52'];
  assert.deepEqual([gap.kind, gap.state, gap.links.issue], ['gap', 'missing', 52]);
  for (const n of [50, 51, 96, 120]) assert.equal(byKey(r)[`issue:${n}`], undefined, `issue ${n}`);
});

test('sessions: active ones are in progress, stale and stopped ones are not, duplicates count once', () => {
  const r = buildStatus(input());
  const sessions = r.items.filter((i) => i.kind === 'session');
  assert.deepEqual(sessions.map((s) => s.key).sort(), ['session:s1', 'session:s2', 'session:s3', 'session:s4']);
  const s = byKey(r);
  assert.deepEqual([s['session:s1'].state, s['session:s1'].section, s['session:s1'].links.pr], ['active', 'now', 202]);
  assert.deepEqual([s['session:s2'].state, s['session:s2'].section], ['stopped', 'done']);
  assert.deepEqual([s['session:s3'].state, s['session:s3'].section], ['stopped', 'done']);
  assert.equal(s['session:s4'].project, 'gtm');
});

test('silent work is warned about', () => {
  const r = buildStatus(input());
  assert.ok(r.warnings.some((w) => w.code === 'silent' && w.key === 'task:core/quiet'));
  assert.ok(!r.warnings.some((w) => w.key === 'task:core/busy'));
});

test('summary counts match the items', () => {
  const r = buildStatus(input());
  const n = (section) => r.items.filter((i) => i.section === section).length;
  assert.equal(r.summary.openPulls, 5);
  assert.equal(r.summary.openTasks, 3);
  assert.equal(r.summary.inProgress, n('now'));
  assert.equal(r.summary.waiting, n('waiting'));
  assert.equal(r.summary.missing, n('missing'));
  assert.equal(r.summary.shipped24h, n('shipped'));
  assert.equal(r.summary.generatedAt, new Date(NOW).toISOString());
});

test('sections are newest first and every item is complete', () => {
  const r = buildStatus(input());
  const sections = new Set(['now', 'waiting', 'left', 'missing', 'shipped', 'done']);
  for (const i of r.items) {
    assert.ok(sections.has(i.section), `${i.key} section ${i.section}`);
    for (const f of ['kind', 'key', 'title', 'state', 'section', 'updatedAt', 'links']) assert.ok(f in i, `${i.key} lacks ${f}`);
    assert.equal(typeof i.title, 'string');
  }
  for (const section of ['now', 'waiting', 'shipped']) {
    const times = r.items.filter((i) => i.section === section).map((i) => Date.parse(i.updatedAt));
    assert.deepEqual(times, [...times].sort((a, b) => b - a), section);
  }
});

test('works on empty input and never mutates or reaches the network', async () => {
  const empty = buildStatus({ now: NOW, tasks: [], claims: [], pulls: [], issues: [], checkins: [] });
  assert.deepEqual(empty.items, []);
  assert.equal(empty.summary.openPulls, 0);
  const saved = globalThis.fetch;
  globalThis.fetch = () => { throw new Error('no network'); };
  try {
    assert.doesNotThrow(() => buildStatus(input()));
  } finally {
    globalThis.fetch = saved;
  }
  const a = JSON.stringify(buildStatus(input()));
  const b = JSON.stringify(buildStatus(input()));
  assert.equal(a, b, 'same input gives the same output');
});
