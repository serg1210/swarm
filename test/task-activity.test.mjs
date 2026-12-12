import test from 'node:test';
import assert from 'node:assert/strict';
import { activeClaims, liveFeed, taskActivity } from '../site/live.mjs';

const now = Date.parse('2026-04-15T12:00:00Z');
const ago = (minutes) => new Date(now - minutes * 60000).toISOString();
const claim = { id: 1, kind: 'claimed', ref: 'core/a', key: 'aaaaaaaa11111111', t: ago(5), ttl: 90, who: 'alex', url: 'https://github.com/org/repo/issues/2' };
const other = { ...claim, id: 2, key: 'bbbbbbbb22222222', t: ago(4), who: 'lee' };
const working = { ref: claim.ref, state: 'w', claim };
const update = { ref: claim.ref, key: claim.key, at: ago(2), status: 'Writing', phase: 'writing' };

test('claim order follows creation, even when a comment was edited later', () => {
  const events = [other, claim];
  assert.equal(activeClaims(events, now).get(claim.ref), claim);
  assert.deepEqual(events, [other, claim]);
  const release = { ...claim, id: 3, t: ago(3), kind: 'released' };
  assert.equal(activeClaims([{ ...release, who: other.who }, ...events], now).get(claim.ref), claim);
  assert.equal(activeClaims([release, ...events], now).get(claim.ref), other);
  assert.equal(activeClaims([{ ...release, t: claim.t }, claim], now).size, 0);
  assert.equal(activeClaims([{ ...claim, t: ago(90) }, { ...other, t: 'bad' }], now).size, 0);
});

test('a submission ends its own claim only and does not end a later attempt', () => {
  const submitted = { kind: 'submitted', ref: claim.ref, key: claim.key.slice(0, 8), t: ago(2) };
  assert.equal(activeClaims([claim, other, submitted], now).get(claim.ref), other);
  const next = { ...claim, t: ago(1), id: 4 };
  assert.equal(activeClaims([next, submitted, claim], now).get(claim.ref), next);
});

test('show the current claimant before the first step and after a re-claim', () => {
  for (const updates of [[], [{ ...update, at: ago(6) }], [{ ...update, key: other.key }]]) {
    const [row] = taskActivity([working], updates);
    assert.equal(row.status, 'Task claimed');
    assert.deepEqual([row.at, row.who, row.url], [claim.t, claim.who, claim.url]);
  }
  assert.deepEqual(taskActivity([working], [update]), [update]);
});

test('drop stale running steps after a release or PR but keep the final update', () => {
  for (const state of ['m', 'r', 'o']) assert.deepEqual(taskActivity([{ ref: claim.ref, state }], [update]), []);
  const final = { ...update, phase: 'submitted', status: 'Pull request #2 opened' };
  assert.deepEqual(taskActivity([{ ref: claim.ref, state: 'r' }], [final, update]), [final]);
  assert.deepEqual(taskActivity([], [final]), []);
});

test('progress belongs to the GitHub account that claimed the task', () => {
  const doc = { kind: 'progress', task: claim.ref, signer: { id: claim.key }, phase: 'writing', status: 'Writing' };
  const body = `<!-- swarm:progress ${Buffer.from(JSON.stringify(doc)).toString('base64')} -->`;
  const comment = (login) => ({ body, user: { login }, updated_at: ago(1) });
  const rows = liveFeed([comment(other.who), comment(claim.who)], { now, claims: [claim] });
  assert.deepEqual(rows.map((r) => r.who), [claim.who]);
});

test('late edits from a previous run cannot win over a new claim from the same worker', () => {
  const doc = { kind: 'progress', task: claim.ref, signer: { id: claim.key }, phase: 'checking', status: 'Checking' };
  const body = `<!-- swarm:progress ${Buffer.from(JSON.stringify(doc)).toString('base64')} -->`;
  const comment = { body, id: 2, created_at: ago(4), updated_at: ago(1), user: { login: claim.who } };
  const reclaim = { ...claim, id: 3, t: ago(4) };
  const opts = { now, claims: [reclaim, claim] };
  assert.deepEqual(liveFeed([comment], opts), []);
  assert.equal(liveFeed([{ ...comment, id: 4 }], opts).length, 1);
});
