import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { deliveredNotices, shipNotices } from '../src/ship-notice.mjs';
import { buildBriefing } from '../src/briefing.mjs';

const me = 'worker';
const receipt = { ts: '2026-06-12T12:00Z', project: 'p', task: 'a', kind: 'receipt', valid: true, signer: { id: me }, agent: { runner: 'shell:codex' } };
const version = {
  id: 'v1', title: 'First', complete: true, tasks: [{ ref: 'p/a', title: 'Fix' }],
  promise: { shippedAt: '2026-06-14', promiseAt: '2026-06-15' },
};
const delivery = { state: 'available', verifiedAt: '2026-06-17T12:00:00Z', targetAt: '2026-06-17' };

test('a duplicate receipt counts once, using the volunteer’s own runner and an exclusive cutoff', () => {
  const options = { me, milestones: [{ ...version, shippedAt: delivery.verifiedAt }], receipts: [receipt, receipt] };
  const [notice] = shipNotices(options);
  assert.equal(notice.text, 'Your task Fix shipped in First.');
  assert.match(notice.share, /leftover Codex quota/);
  assert.deepEqual(shipNotices({ ...options, since: '2026-06-17T14:00:00+02:00' }), []);
  assert.deepEqual(shipNotices({ ...options, me: null }), []);
});

test('only a valid receipt and verified availability can trigger a notice', () => {
  const notices = (d, r = receipt) => deliveredNotices({
    me, repo: 'example/repo', projects: [{ id: 'p', milestones: [{ ...version, delivery: d }] }],
    receipts: [r], now: new Date('2026-06-18'), home: path.join(os.tmpdir(), 'unused-notice-home'),
  });
  assert.deepEqual(notices(null), []);
  assert.deepEqual(notices(delivery, { ...receipt, ts: '2026-06-17T12:01Z' }), []);
  assert.deepEqual(notices({ ...delivery, state: 'merged' }), []);
  assert.deepEqual(notices({ ...delivery, verifiedAt: '2026-06-19' }), []);
  assert.deepEqual(notices(delivery, { ...receipt, valid: false }), []);
  assert.deepEqual(notices(delivery, { ...receipt, kind: 'review' }), []);
  assert.deepEqual(notices(delivery, { ...receipt, signer: { id: 'other' } }), []);
});

test('briefings preview the newest delivery first and a real run remembers it per repository and worker', t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-notices-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const second = { ...version, title: 'Second', id: 'v2', delivery: { ...delivery, verifiedAt: '2026-06-18T00:00:00Z' } };
  const projects = [{ id: 'p', milestones: [{ ...version, delivery }, second] }];
  const options = { home, me, repo: 'owner/name', projects, receipts: [receipt], now: new Date('2026-06-19') };
  const shipped = deliveredNotices(options);
  assert.deepEqual(shipped.map(n => n.version), ['Second', 'First']);
  assert.equal(shipped[1].text, 'Your task Fix shipped in First, 1 day late.');
  assert.deepEqual(fs.readdirSync(home), []);
  const brief = buildBriefing({ shipped });
  assert.equal(brief.after[0].label, shipped[0].text);
  assert.equal(brief.after[0].copy, shipped[0].share);
  assert.ok(brief.text.includes(shipped[1].text));
  assert.deepEqual(deliveredNotices({ ...options, mark: true }), shipped);
  assert.deepEqual(deliveredNotices(options), []);
  assert.deepEqual(deliveredNotices({ ...options, repo: 'other/name' }), shipped);
  assert.deepEqual(deliveredNotices({ ...options, me: 'other', receipts: [{ ...receipt, signer: { id: 'other' } }] }), shipped);
});

test('the verified build reaches the briefing and share, and repeated previews leave new releases unread', t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-read-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const url = 'https://builds.example.org/demo_v2?game=run#start';
  const project = { id: 'p', milestones: [{ ...version, delivery }] };
  const options = { home, me, repo: 'org/game', projects: [project], receipts: [receipt], now: new Date('2026-06-20') };
  deliveredNotices({ ...options, mark: true });
  project.milestones.push({ ...version, id: 'v2', title: 'Second', demo: 'https://stale.example.org',
    delivery: { ...delivery, url, verifiedAt: '2026-06-19T01:00:00Z' } });
  for (const mark of [undefined, false]) {
    const shipped = deliveredNotices({ ...options, mark });
    assert.deepEqual(shipped.map(n => n.version), ['Second']);
    const offer = buildBriefing({ shipped }).after[0];
    assert.ok(offer.label.includes(url));
    assert.ok(offer.action.copy.includes(url));
    assert.doesNotMatch(offer.action.copy, /stale/);
  }
  assert.equal(deliveredNotices({ ...options, mark: true }).length, 1);
  assert.deepEqual(deliveredNotices(options), []);
});

test('unsafe destinations, unverified demos and evidence URLs are never offered as builds', () => {
  for (const url of ['javascript:alert(1)', 'https://me:pass@evil.example/', 'https://evil.example/\n# heading', 'https://evil.example/[x](y)']) {
    const milestone = { ...version, shippedAt: delivery.verifiedAt, demo: 'https://unverified.example/',
      delivery: { ...delivery, url, evidence: 'https://evidence.example/' } };
    const [notice] = shipNotices({ me, receipts: [receipt], milestones: [milestone] });
    assert.doesNotMatch(notice.text + notice.share, /Try it|evil|javascript|unverified|evidence/);
  }
});
