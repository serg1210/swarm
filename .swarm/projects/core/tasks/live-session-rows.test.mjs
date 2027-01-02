import test from 'node:test';
import assert from 'node:assert/strict';
import { projectList } from '../../../../site/swarm-bridge.mjs';

const repo = 'org/repo', ref = 'core/one', at = '2027-01-01T10:00:00Z';
const task = { ref, state: 'w', title: 'Resolve a conflict', claim: { who: 'Sam', id: 8 } };
function view(live, offline = false, tasks = [task]) {
  const p = { id: 'core', name: 'Core', key: repo + '#core', repo, merged: 0, tasks, milestones: [], offline };
  return projectList({ projects: [p], groups: new Map([[repo, { live, events: [] }]]) })[0];
}
test('one account can run five direct sessions and a claim alone adds no sixth', () => {
  const rows = Array.from({ length: 5 }, (_, i) => ({ direct: true, key: String(i + 1), ref: 'core/session-' + (i + 1),
    who: i ? 'Sam' : 'sam', project: 'core', phase: 'coding', agent: 'Codex', at }));
  const input = [...rows, rows[0], { ...rows[0], key: '7', who: 'Pat', project: 'gtm' }];
  const p = view(input);
  assert.equal(p.sessionCount, 5);
  assert.equal(p.count, 1);
  assert.equal(p.live.filter(a => a.active).length, 5);
  assert.equal(view([], true).sessionCount, null);
  assert.equal(view([], true).count, null);
  assert.equal(view([]).sessionCount, 0);
  assert.equal(view([{ who: 'Sam', ref, phase: 'claimed', at }]).sessionCount, 0);
});
test('a newer check supersedes writing without losing task, provider, step or evidence', () => {
  const url = 'https://github.com/org/repo/issues/9#issuecomment-11';
  const old = { ref, claimId: 8, who: 'Sam', at, agent: 'Codex', phase: 'writing', status: 'Writing', url };
  const next = { ...old, phase: 'checking', status: 'Running check: unit-tests', step: 3, total: 6, at: '2027-01-01T10:02:00Z' };
  const active = view([next, old]).live.filter(row => row.active);
  assert.equal(active.length, 1);
  for (const field of ['ref', 'at', 'agent', 'phase', 'step', 'total', 'url']) assert.equal(active[0][field], next[field]);
  assert.match(active[0].text, /Resolve a conflict/);
  assert.match(active[0].text, /unit-tests/);
  assert.notEqual(view([{ ...next, url: 'https://example.org' }]).live[0].url, 'https://example.org');
});
