import test from 'node:test';
import assert from 'node:assert/strict';
import { personalLedgerNote } from '../src/ledger.mjs';

const receipt = {
  valid: true, kind: 'receipt', signer: { id: 'mine', handle: 'dev' },
  project: 'core', task: 'fix', ts: '2026-02-12T15:00:00Z',
};

test('a personal note uses the latest signing time even with offsets and other workers', () => {
  const entries = [
    receipt,
    { ...receipt, task: 'old', ts: '2026-02-12T16:00:00+02:00' },
    ...Array(24).fill({ ...receipt, signer: { id: 'other', handle: 'dev' }, task: 'other', ts: '2026-02-13T15:00:00Z' }),
  ];
  const note = personalLedgerNote(entries, 'mine');
  assert.match(note, /core\/fix was merged/);
  assert.doesNotMatch(note, /2026|core\/(old|other)|--repo|--start/);
  assert.match(note, /swarm first/);
  assert.match(note, /swarm schedule/);
  assert.equal(personalLedgerNote(entries, null), null);
  assert.equal(personalLedgerNote(entries, 'unknown'), null);
});

test('only verified receipts with valid refs and dates count', () => {
  for (const patch of [
    { valid: false }, { valid: 'true' }, { kind: 'review' }, { signer: null },
    { project: 'bad/key' }, { task: 'X' }, { project: ['core'] }, { task: undefined },
    { ts: 'bad' }, { ts: null }, { ts: '2026-02-30T12:00:00Z' },
  ]) assert.equal(personalLedgerNote([{ ...receipt, ...patch }], 'mine'), null);
});
