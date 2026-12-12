import test from 'node:test';
import assert from 'node:assert/strict';
import { shipNotices } from '../../../../src/ship-notice.mjs';
import { nextOffers, SITE } from '../../../../src/offers.mjs';

const r = (task, id) => ({ project: 'core', task, signer: { id } });
const milestones = [
  { title: 'v1.0 Promises', complete: true, shippedAt: '2026-12-14T12:00:00Z', promiseAt: '2026-12-17T12:00:00Z', tasks: [{ ref: 'core/a', title: 'Focus' }, { ref: 'core/b', title: 'Effort' }] },
  { title: 'v1.1 Ship day', complete: true, shippedAt: '2026-12-20T12:00:00Z', tasks: [{ ref: 'core/c', title: 'Release notes' }] },
  { title: 'v1.2 Quests', complete: false, tasks: [{ ref: 'core/d', title: 'Rounds' }] },
];

test('one notice per shipped version the volunteer built, newest first', () => {
  const receipts = [r('a', 'me'), r('b', 'me'), r('c', 'me'), r('d', 'me'), r('a', 'other')];
  const notices = shipNotices({ me: 'me', milestones, receipts });
  assert.deepEqual(notices.map((n) => n.version), ['v1.1 Ship day', 'v1.0 Promises']);
  assert.equal(notices[0].text, 'Your task Release notes shipped in v1.1 Ship day.');
  assert.equal(notices[1].text, 'Your 2 tasks shipped in v1.0 Promises, 3 days early.');
  assert.equal(notices[1].share, `I helped ship v1.0 Promises with my leftover Claude quota. Join me: ${SITE}`);
});

test('only versions shipped since the last run, and only the volunteer\'s own work', () => {
  const receipts = [r('a', 'me'), r('c', 'me')];
  assert.deepEqual(shipNotices({ me: 'me', milestones, receipts, since: '2026-12-15T00:00:00Z' }).map((n) => n.version), ['v1.1 Ship day']);
  assert.deepEqual(shipNotices({ me: 'someone', milestones, receipts }), []);
  const one = shipNotices({ me: 'me', milestones, receipts: [r('a', 'me')], site: 'https://example.org/' });
  assert.equal(one[0].text, 'Your task Focus shipped in v1.0 Promises, 3 days early.');
  assert.ok(one[0].share.endsWith('Join me: https://example.org/'));
});

test('margins: late, on time, one day', () => {
  const m = (shippedAt, promiseAt) => shipNotices({ me: 'me', milestones: [{ title: 'v', complete: true, shippedAt, promiseAt, tasks: [{ ref: 'core/a', title: 'A' }] }], receipts: [r('a', 'me')] })[0].text;
  assert.equal(m('2026-12-14T12:00:00Z', '2026-12-13T12:00:00Z'), 'Your task A shipped in v, 1 day late.');
  assert.equal(m('2026-12-14T12:00:00Z', '2026-12-14T20:00:00Z'), 'Your task A shipped in v, on time.');
});

test('the newest notice comes first among the offers', () => {
  const shipped = shipNotices({ me: 'me', milestones, receipts: [r('a', 'me')] });
  const briefing = { quota: { go: true }, next: { task: 'core/x', title: 'X', project: 'serg1210/swarm#core', projectName: 'Swarm core' }, projects: [] };
  const offers = nextOffers({ briefing, stats: { week: { tasks: 4 }, me: { tasks: 1 } }, shipped });
  assert.deepEqual(offers[0], { kind: 'shipped', label: shipped[0].text, detail: shipped[0].share, copy: shipped[0].share, action: { copy: shipped[0].share } });
  assert.equal(offers.length, 4);
  assert.equal(offers.at(-1).kind, 'invite');
  assert.equal(nextOffers({ briefing, stats: null })[0].kind, 'another', 'no notices, no change');
});
