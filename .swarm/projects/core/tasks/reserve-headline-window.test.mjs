import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBriefing } from '../../../../src/briefing.mjs';

const now = new Date('2026-12-13T00:00:00Z');
const stop = { go: false, reason: '5-hour quota is 85% used' };

test('the reserve headline names the window that reached the reserve', () => {
  const b = buildBriefing({ rateLimit: { weekly: { utilization: 0.4 }, fiveHour: { utilization: 0.85 } }, decision: stop, now });
  assert.equal(b.quota.headline, 'Reserve reached: 85% used. Nothing spent.');
  assert.equal(b.steps[1], 'Quota: 85% used, reserve reached');
  const weekly = buildBriefing({ rateLimit: { weekly: { utilization: 0.85 } }, decision: stop, now });
  assert.equal(weekly.quota.headline, 'Reserve reached: 85% used. Nothing spent.');
  const go = buildBriefing({ rateLimit: { weekly: { utilization: 0.6 }, fiveHour: { utilization: 0.1 } }, decision: { go: true }, now });
  assert.equal(go.quota.headline, '40% left this week. Swarm uses 20%.');
});
