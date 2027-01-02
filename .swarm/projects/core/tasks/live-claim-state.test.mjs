import test from 'node:test';
import assert from 'node:assert/strict';
import { activeClaims, workingNow, liveFeed, checkIns } from '../../../../site/live.mjs';
import { liveProject } from '../../../../site/cards.mjs';

const now = Date.UTC(2027, 0, 1);
const ago = ms => new Date(now - ms).toISOString();
const ref = 'core/demo', key = 'aaaabbbbccccdddd';
const claim = { id: 20, ref, key, who: 'sam', kind: 'claimed', t: ago(30000), ttl: 90 };
function model(updates) {
  const working = workingNow(activeClaims([claim], now), updates, now);
  return liveProject({ id: 'core', tasks: [{ ref, state: 'open' }] }, { now, working, forecast: () => null });
}
test('a recent reservation without progress stays unavailable but does not count as work', () => {
  const p = model([]);
  assert.equal(p.open, 0);
  assert.equal(p.working, 0);
  assert.equal(p.tasks[0].state, 'q');
  assert.equal(p.tasks[0].claim.reserved, true);
  const update = { ref, key, phase: 'writing', at: ago(2000) };
  assert.equal(model([update]).working, 1);
  for (const phase of ['released','submitted','held']) assert.equal(model([{ ...update, phase }]).working, 0);
});

test('use a known provider and match claim identifiers without rejecting older records', () => {
  const comment = (claimId, agent = 'Codex') => {
    const doc = { kind: 'progress', task: ref, signer: { id: key }, claimId, agent, phase: 'checking', status: 'Checking' };
    return { id: 21, user: { login: 'sam' }, created_at: ago(25000), updated_at: ago(10),
      body: '<!-- swarm:progress ' + Buffer.from(JSON.stringify(doc)).toString('base64') + ' -->' };
  };
  const parse = c => liveFeed([c], { now, claims: [claim] });
  assert.equal(parse(comment(20))[0].agent, 'Codex');
  assert.equal(parse(comment(19)).length, 0);
  assert.equal(parse(comment(undefined)).length, 1);
  assert.equal(parse(comment(20, 'arbitrary text'))[0].agent, 'Agent');
  const direct = { ...comment(20), body: 'Swarm active core claude testing',
    issue_url: 'https://api.github.com/repos/serg1210/swarm/issues/120' };
  assert.equal(checkIns([direct], now)[0].agent, 'Claude');
});
