import test from 'node:test';
import assert from 'node:assert/strict';
import { milestoneNotes, releaseNotes } from '../src/release.mjs';

const tasks = [{ ref: 'core/a', title: 'A' }, { ref: 'core/b', title: 'B', outcome: 'Works offline' }];
const milestone = {
  id: '1', title: 'v1', benefit: 'Faster builds', complete: true, tasks,
  promise: { openedAt: '2026-10-09T12:15:00Z', promiseAt: '2026-10-13T12:00:00Z', shippedAt: '2026-10-10T00:00:00Z' },
};
const receipt = (task, name, ts) => ({
  task, project: 'core', signer: { handle: name }, valid: true, kind: 'receipt', ts,
  usage: { inputTokens: 56000, outputTokens: 500, costUsd: 0.125 },
});
const receipts = [
  receipt('a', 'later', '2026-10-09T15:00:00Z'),
  receipt('b', '@Zoe!', '2026-10-09T14:00:00Z'),
  receipt('a', 'Alex', '2026-10-09T16:00:00+03:00'),
  { ...receipt('a', 'other', '2026-10-09T12:00:00Z'), project: 'gtm' },
];

test('credits use the earliest time per project/task, with alphabetical ties and unrounded sums', () => {
  const notes = releaseNotes({ milestone, tasks, receipts, shippedAt: '2026-10-10' });
  assert.ok(notes.includes('- A\n- Works offline'));
  assert.ok(notes.endsWith('## Built by\n\n- Alex (1 task)\n- Zoe (1 task)\n\n2 tasks · 113k tokens · $0.25 of donated quota\n'));
});

test('merged work produces a draft until verified, then measures delivery against the original target', () => {
  const ledger = [...receipts, { ...receipt('a', 'invalid', '2026-10-09T12:00:00Z'), valid: false }];
  const draft = milestoneNotes(milestone, ledger);
  assert.match(draft, /Draft/);
  assert.doesNotMatch(draft, /shipped|Open to ship|invalid/);
  assert.throws(() => milestoneNotes({ ...milestone, complete: false }, ledger), /incomplete/);
  const delivery = { state: 'available', verifiedAt: '2026-10-11T00:00:00Z', targetAt: '2026-10-10T12:00:00Z', url: 'https://example.com/app' };
  const notes = milestoneNotes({ ...milestone, delivery }, ledger);
  assert.doesNotMatch(notes, /Draft|invalid/);
  assert.ok(notes.includes('Try it: https://example.com/app'));
  assert.ok(notes.includes('Promised Oct 10, shipped Oct 11: 1 day late.\nOpen to ship: 36 hours.'));
});

test('notes cannot add sections or mentions from task text and donor handles', () => {
  const bad = { ...tasks[0], title: 'See @team\n## More' };
  const notes = releaseNotes({ milestone, tasks: [bad], receipts: [{ ...receipt('a', '@', '2026-10-09'), usage: { costEstimated: true, costUsd: 2 } }] });
  assert.doesNotMatch(notes, /@team|\n## More/);
  assert.ok(notes.includes('- anon (1 task)'));
  assert.ok(notes.includes('1 task · 0 tokens · $0.00'));
});

test('one handle receives one credit line across several workers', () => {
  const distinct = ['a', 'b'].map((task, i) => ({
    ...receipt(task, 'dev', '2026-10-09'),
    signer: { id: 'worker' + i, handle: 'dev' },
  }));
  const notes = releaseNotes({ milestone, tasks, receipts: distinct, shippedAt: '2026-10-10' });
  assert.ok(notes.includes('- dev (2 tasks)'));
});

test('the verified destination keeps its exact query and fragment and never falls back to an old demo', () => {
  const url = 'https://example.org/game_v2?player=one#start';
  const delivery = { state: 'available', url, verifiedAt: '2026-10-10T12:00:00Z', openedAt: '2026-10-09T12:00:00Z', targetAt: '2026-10-11T12:00:00Z' };
  const m = { ...milestone, demo: 'https://old.example.org/', delivery, promise: null };
  const notes = milestoneNotes(m, receipts);
  assert.ok(notes.includes('Try it: ' + url));
  assert.ok(notes.includes('Promised Oct 11, shipped Oct 10: 1 day early.'));
  assert.doesNotMatch(notes, /old\.example/);
  assert.doesNotMatch(milestoneNotes({ ...m, delivery: { ...delivery, state: 'withdrawn' } }, receipts), /Try it|shipped/);
  assert.doesNotMatch(milestoneNotes({ ...m, delivery: { ...delivery, url: 'https://admin:token@example.org/' } }, receipts), /Try it|token@/);
});
