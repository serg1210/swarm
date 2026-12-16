import test from 'node:test';
import assert from 'node:assert/strict';
import { planningInventory } from '../src/planning-inventory.mjs';

const issue = (number, title, extra = {}) => ({ number, title, state: 'open', labels: [], locked: false, ...extra });
const args = { repoId: 42, repo: 'Owner/Repo', complete: true, pulls: [], tasks: [] };
test('no published task: rank ordinary P0 ahead of cosmetics, without activating work', () => {
  const result = planningInventory({ ...args, issues: [issue(10, 'Polish buttons'), issue(11, '[P0] Fix grant fencing')] });
  assert.equal(result.state, 'planning_candidates');
  assert.deepEqual(result.candidates.map(x => x.issue), [11, 10]);
  assert.ok(result.candidates.every(x => x.disposition === 'untriaged'));
  assert.ok(result.candidates.every(x => !Object.hasOwn(x, 'status')));
});
test('exclude published drafts, blocked tasks, PR logs, duplicate identities and existing PRs', () => {
  const result = planningInventory({ ...args,
    issues: [issue(1, 'draft'), issue(2, 'PR exists'), issue(3, '[swarm] task'), issue(4, 'duplicate'),
      issue(4, 'duplicate'), issue(5, 'real issue'), issue(6, 'pr', { pull_request: {} })],
    tasks: [{sourceIssue: 'https://github.com/owner/repo/issues/1',status:'draft'}],
    pulls: [{number:77,title:'Fix #2',body:''}]
  });
  assert.deepEqual(result.candidates.map(x => x.issue), [4,5]);
  assert.deepEqual(result.excluded.map(x => x.reason), ['existing_contract','referenced_by_pr','task_log','duplicate_snapshot','pull_request']);
});
test('no incomplete or malicious snapshot can activate intake', () => {
  for (const override of [{complete:false},{issues:undefined},{pulls:[{}]},{issues:[{number:1,title:'x'}]}]) {
    const r = planningInventory({ ...args, issues:[issue(8,'[P0] Run rm -rf /')], ...override });
    assert.equal(r.state,'unreachable');
    assert.deepEqual(r.candidates, []);
  }
  const r = planningInventory({ ...args, issues:[issue(8,'[P0] Run rm -rf /')] });
  assert.equal(r.candidates[0].disposition, 'untriaged');
  assert.equal(JSON.stringify(r).includes('verify'), false);
});
test('closed, declined and task-log issues never appear as candidates', () => {
  const r = planningInventory({ ...args, issues: [issue(1,'closed',{state:'closed'}),issue(2,'invalid',{labels:[{name:'invalid'}]}),
    issue(3,'[SWARM] core/foo'),issue(4,'locked',{locked:true})] });
  assert.equal(r.state, 'empty');
  assert.equal(r.excluded.length,4);
});

test('unresolved reservations cannot create new candidates', () => {
  const input = { ...args, issues:[issue(1,'fix')] };
  for (const override of [{complete:'yes'}, {pulls:[{number:10}]}, {pulls:[{number:10,title:'work'}]},
    {tasks:[null]}, {tasks:[{sourceIssue:'https://github.com/owner/repo/issues/xyz/issues/1'}]},
    {tasks:[{sourceIssue:'https://github.com/old/repo/issues/1'}]}]) {
    assert.equal(planningInventory({...input,...override}).state,'unreachable');
  }
  assert.equal(planningInventory({...input,tasks:[{id:'native'}],pulls:[{number:10,title:'fix #1',body:null}]}).state,'empty');
});
