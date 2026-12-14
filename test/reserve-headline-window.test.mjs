import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBriefing } from '../src/briefing.mjs';

const now = new Date('2026-12-13T00:00:00Z');

test('a 5-hour stop puts the 5-hour usage in the headline and the checklist', () => {
  const b = buildBriefing({ rateLimit: { weekly: { utilization: 0.4 }, fiveHour: { utilization: 0.85 } }, decision: { go: false, reason: '5-hour quota is 85% used' }, now });
  assert.equal(b.quota.headline, 'Reserve reached: 85% used. Nothing spent.');
  assert.equal(b.quota.line, 'Quota: 85% used, reserve reached');
});

test('a weekly stop still names the weekly window when the 5-hour one has room', () => {
  const b = buildBriefing({ rateLimit: { weekly: { utilization: 0.9 }, fiveHour: { utilization: 0.1 } }, decision: { go: false }, now });
  assert.equal(b.quota.headline, 'Reserve reached: 90% used. Nothing spent.');
  assert.equal(b.quota.line, 'Quota: 90% used, reserve reached');
});

test('weekly-only, paced and go headlines are unchanged', () => {
  const weekly = buildBriefing({ rateLimit: { weekly: { utilization: 0.85 } }, decision: { go: false }, now });
  assert.equal(weekly.quota.headline, 'Reserve reached: 85% used. Nothing spent.');
  const paced = buildBriefing({ rateLimit: { weekly: { utilization: 0.4 }, fiveHour: { utilization: 0.85 } }, decision: { go: false, paced: true }, now });
  assert.equal(paced.quota.headline, '40% used. You will likely need the rest.');
  const go = buildBriefing({ rateLimit: { weekly: { utilization: 0.6 }, fiveHour: { utilization: 0.1 } }, decision: { go: true }, now });
  assert.equal(go.quota.headline, '40% left this week. Swarm uses 20%.');
});
