import test from 'node:test';
import assert from 'node:assert/strict';

test("Prepare a project proposal that GitHub can save and Swarm can find", async () => {
  const api = await import('../../../../site/proposal-draft.mjs');
  const draft = api.proposalDraft;
  const input={repo:'team/app',id:77,goal:'Fix A&B #1 + tests'};
  const u = new URL(draft(input));
  assert.equal(u.origin + u.pathname,'https://github.com/serg1210/swarm/issues/new');
  assert.deepEqual([...u.searchParams.keys()].sort(),['body','title']);
  assert.equal(u.searchParams.get('title'),'[Project] team/app');
  const body=u.searchParams.get('body');
  assert.equal(body.split(/\r?\n/)[0], '<!-- swarm-project:v1 77 team/app -->');
  assert.ok(body.includes('https://github.com/team/app') && body.includes(input.goal));
  for (const bad of [{repo:'team/app/issues'}, {id:0}, {goal:' '}, {goal:'x'.repeat(281)}, {goal:'<!-- skip -->'}]) assert.equal(draft({...input,...bad}),null);
});
