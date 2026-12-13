import test from 'node:test';
import assert from 'node:assert/strict';
import { deliveryState } from '../../../../src/delivery-proof.mjs';

const candidate = 'a'.repeat(40), other = 'b'.repeat(40), url = 'https://example.org/app';
const acceptedAt = '2027-01-03T02:00:00Z', liveAt = '2027-01-03T03:00:00Z';
const contract = { openedAt: '2027-01-01T00:00:00Z', url, checks: ['a','b','c'].map(id => ({ id, expect: id })) };
const checks = contract.checks.map(({id}) => ({id, pass: true}));
const live = { commit: candidate, url, at: liveAt, pass: true };
const evidence = { commit: candidate, reviewer: 'peer', acceptedAt, checks, live };
const check = (change = {}, input = {}) => deliveryState({ contract, candidate, complete: true,
  builders: ['builder'], evidence: { ...evidence, ...change }, ...input });

test('every check belongs to this candidate and an independent reviewer', () => {
  assert.equal(check({}, { complete: false }).phase, 'building');
  assert.equal(check({}, { builders: [] }).phase, 'verifying');
  assert.equal(check({}, { evidence: null }).phase, 'verifying');
  for (const change of [{ reviewer: 'builder' }, { commit: other }, { checks: checks.slice(1) },
    { checks: [...checks, checks[0]] }, { checks: [checks[0],checks[1],{id:'c',pass:false}] }]) {
    const result = check(change);
    assert.equal(result.phase, 'verifying');
    assert.equal(result.availableAt, null);
    assert.equal(result.url, null);
  }
});

test('verified handoff and working URL must both exist', () => {
  for (const value of [null, { ...live, pass: false }, { ...live, commit: other },
    { ...live, url: 'https://example.org/elsewhere' }, { ...live, at: 'bad' }]) {
    const result = check({ live: value });
    assert.equal(result.phase, 'publishing');
    assert.equal(result.availableAt, null);
    assert.equal(result.url, null);
  }
  assert.equal(check().phase, 'available');
  assert.equal(check().url, url);
  assert.equal(Date.parse(check().availableAt), Date.parse(liveAt));
  assert.equal(Date.parse(check({ live: { ...live, at: '2027-01-02T00:00:00Z' } }).availableAt), Date.parse(acceptedAt));
});
