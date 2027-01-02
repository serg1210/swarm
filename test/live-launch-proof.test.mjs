import test from 'node:test';
import assert from 'node:assert/strict';
import { hasRunProgress, joinResult, joinState } from '../site/join-confirm.mjs';

const now = Date.parse('2027-03-01T22:00:00Z');
const pending = { repo: 'org/app', ref: 'core/fix', login: 'sam', sentAt: now - 30000 };
const row = { repo: 'Org/App', ref: pending.ref, who: 'Sam', phase: 'writing', at: new Date(now).toISOString() };
const claim = { ...pending, kind: 'claimed', at: pending.sentAt };

test('a reservation keeps the claim state but only agent progress earns Running', () => {
  const reservation = { ...row, phase: 'claimed', status: 'Task claimed' };
  const result = rows => joinResult(pending, [claim], now, { active: hasRunProgress(pending, rows, now) });
  assert.equal(joinState(pending, [claim], now), 'running');
  assert.match(result([reservation, { ...row, direct: true }]).text, /^Claim recorded/);
  for (const phase of ['writing', 'checking', 'reviewing']) {
    assert.match(result([reservation, { ...row, phase }]).text, /^Running/);
  }
});

test('only the selected task, account and known claim can confirm progress', () => {
  const selection = { ...pending, claimId: 7 };
  const matches = change => hasRunProgress(selection, [{ ...row, claimId: 7, ...change }], now);
  assert.equal(matches({}), true);
  for (const change of [{ repo: 'other/app' }, { who: 'Pat' }, { ref: 'core/Fix' },
    { claimId: undefined }, { claimId: 8 }, { direct: true }]) {
    assert.equal(matches(change), false);
  }
  for (const phase of ['released', 'held', 'submitted', 'merged', 'unknown']) {
    assert.equal(matches({ phase }), false);
  }
});

test('progress must be a fresh ISO timestamp within the launch window', () => {
  const matches = (at, time = now) => hasRunProgress(pending, [{ ...row, at }], time);
  const start = new Date(pending.sentAt).toISOString();
  assert.equal(matches(start), true);
  assert.equal(matches(start, pending.sentAt + 899999), true);
  assert.equal(matches(start, pending.sentAt + 900000), false);
  for (const at of [new Date(pending.sentAt - 1).toISOString(), new Date(now + 1).toISOString(),
    new Date(now).toUTCString(), '2027-02-29T22:00:00Z', 'invalid', now]) {
    assert.equal(matches(at), false);
  }
});

test('release, submission and merge take precedence over active progress', () => {
  const result = events => joinResult(pending, [claim, ...events], now, { active: true });
  const submitted = { ...claim, kind: 'submitted', at: now, pr: 12 };
  assert.equal(result([{ ...claim, kind: 'released', at: now }]).state, 'stopped');
  assert.equal(result([submitted]).state, 'submitted');
  assert.equal(result([submitted, { ...submitted, kind: 'merged' }]).state, 'merged');
});
