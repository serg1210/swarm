import test from 'node:test';
import assert from 'node:assert/strict';
import { activeClaims, liveFeed, taskActivity, workingNow } from '../site/live.mjs';
import { liveProject, pieceTip, selectedTask } from '../site/cards.mjs';

const now = Date.UTC(2027, 0, 1);
const ref = 'core/demo';
const claim = { kind: 'claimed', ref, id: 10, key: 'aaaabbbbcccc', who: 'sam', t: new Date(now).toISOString(), ttl: 90 };
const project = { id: 'core', tasks: [{ ref, title: 'Demo', state: 'open' }] };

function board(updates, minutes = 0) {
  const at = now + minutes * 60000;
  const working = workingNow(activeClaims([claim], at), updates, at);
  return liveProject(project, { working, now: at, forecast: () => null });
}

test('a new claim reserves the task immediately and the fallback cannot start it', () => {
  const fallback = taskActivity([{ ref, state: 'w', claim }], []);
  for (const updates of [[], fallback]) {
    const p = board(updates);
    const [task] = p.tasks;
    assert.equal(task.state, 'q');
    assert.equal(task.claim.reserved, true);
    assert.equal(p.open, 0);
    assert.equal(p.working, 0);
    assert.equal(selectedTask({ ...project, ...p }, ref), null);
    assert.match(pieceTip(task), /Reserved/);
    assert.doesNotMatch(pieceTip(task), /Work on this/);
    assert.deepEqual(taskActivity(p.tasks, updates), []);
  }
  assert.equal(board([], 89).open, 0);
  assert.equal(board([], 90).open, 1);
});

test('matching progress starts work even when the starting phase is claimed', () => {
  for (const phase of ['claimed', 'starting', 'writing', 'checking']) {
    const doc = { kind: 'progress', task: ref, signer: { id: claim.key }, claimId: claim.id,
      phase, status: 'Step one', agent: 'Codex', step: 1, total: 3 };
    const comment = { id: 11, created_at: claim.t, user: { login: claim.who },
      html_url: 'https://github.com/org/repo/issues/1#issuecomment-11',
      body: '<!-- swarm:progress ' + Buffer.from(JSON.stringify(doc)).toString('base64') + ' -->' };
    const updates = liveFeed([comment], { now, claims: [claim] });
    const p = board(updates);
    assert.equal(p.working, 1);
    assert.equal(p.tasks[0].claim.reserved, false);
    assert.deepEqual(taskActivity(p.tasks, updates), updates);
    assert.equal(board(updates, 15).working, 0);
    assert.equal(board(updates, 15).open, 0);
  }
});
