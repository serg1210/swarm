import test from 'node:test';
import assert from 'node:assert/strict';
import { projectList } from '../site/swarm-bridge.mjs';

const repo = 'team/tools';
const ref = 'core/build';
const at = '2027-01-01T09:00:00Z';
const later = '2027-01-01T09:03:00Z';
const task = { ref, title: 'Repair the build', state: 'w', claim: { who: 'Pat', id: 5 } };
const writing = { ref, who: 'Ada', key: 'worker', at, phase: 'writing', status: 'Writing', claimId: 5 };

function view(live, offline = false, events = []) {
  const project = { repo, id: 'core', key: repo + '#core', tasks: [task], milestones: [], merged: 0, offline };
  return projectList({ projects: [project], groups: new Map([[repo, { live, events }]]) })[0];
}

test('five direct sessions share one account within their project and repository', () => {
  const sessions = Array.from({ length: 5 }, (_, i) => ({
    direct: true, project: 'core', ref: 'core/session-' + (i + 1), key: i ? String(i + 1) : undefined,
    who: i ? 'Ada' : 'ada', at, phase: 'coding', status: 'Codex · coding'
  }));
  const project = view([
    ...sessions, ...sessions,
    { ...sessions[1], key: '6', project: 'other' },
    { ...sessions[1], key: '7', repo: 'other/tools' }
  ]);
  assert.equal(project.count, 1);
  assert.equal(project.sessionCount, 5);
  assert.equal(project.live.filter((row) => row.active).length, 5);
  assert.equal(project.live[0].agent, 'Codex');
});

test('latest check retains task context and evidence across out-of-order samples', () => {
  const check = {
    ...writing, at: later, phase: 'checking', step: 2, total: 4, agent: 'Claude',
    status: 'Running unit tests', url: 'https://github.com/team/tools/issues/4#issuecomment-22'
  };
  const project = view([check, writing]);
  assert.equal(project.sessionCount, 1);
  const [row] = project.live;
  for (const field of ['who', 'ref', 'at', 'phase', 'step', 'total', 'agent', 'status', 'url']) {
    assert.equal(row[field], check[field]);
  }
  assert.ok(row.text.includes(task.title));
  assert.ok(row.text.includes(check.status));
});

test('claims distinguish sessions and older samples fall back to worker keys', () => {
  const legacy = { ...writing, claimId: undefined };
  const project = view([writing, { ...writing, claimId: 6 }, legacy, legacy, { ...legacy, key: 'second' }]);
  assert.equal(project.sessionCount, 4);
  assert.equal(project.count, 1);
});

test('claims, PRs and terminal reports do not count, and offline history remains visible', () => {
  const rows = [
    writing, { ...writing, phase: 'released', at: later },
    { ref, phase: 'claimed', who: 'Pat' }, { ref, pr: 9, who: 'Ada' },
    { ref, phase: 'held', who: 'Lin' }, { ref, phase: 'submitted', who: 'Sam' }
  ];
  for (const live of [[], rows]) {
    const project = view(live);
    assert.equal(project.count, 0);
    assert.equal(project.sessionCount, 0);
    assert.equal(project.live.some((row) => row.active), false);
  }
  const offline = view([writing], true, [{ kind: 'submitted', ref, pr: 9, who: 'Ada', t: later }]);
  assert.equal(offline.count, null);
  assert.equal(offline.sessionCount, null);
  assert.deepEqual(offline.live.map((row) => row.pr), [9]);
  assert.ok(!offline.live[0].active);
});

test('only known agents and matching GitHub issue comment links survive', () => {
  for (const url of [
    'https://github.com/other/tools/issues/4#issuecomment-22',
    'https://github.com/team/tools/pull/4#issuecomment-22',
    'https://github.com/team/tools/issues/4',
    'https://github.com.example/team/tools/issues/4#issuecomment-22',
    'javascript:alert(1)'
  ]) {
    const [row] = view([{ ...writing, url, agent: 'constructor' }]).live;
    assert.ok(!row.url);
    assert.equal(row.agent, 'Agent');
  }
});
