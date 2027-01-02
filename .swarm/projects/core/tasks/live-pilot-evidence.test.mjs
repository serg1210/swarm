import test from 'node:test';
import assert from 'node:assert/strict';
import { auditDelivery } from '../../../../src/activity-audit.mjs';

test('the eight-second coding phase missed on v0.6.9 remains in the denominator', () => {
  const emissions = [0, 8000].map((at, i) => ({
    at, id: 'run:' + (i + 1), type: i ? 'transition' : 'start', host: 'cli', provider: 'Codex',
    clients: [{ id: 'browser', connected: true, visible: true }],
  }));
  const result = auditDelivery({ synchronized: true, emissions,
    accepted: emissions.map(({ id, at }) => ({ id, acceptedAt: at })),
    receipts: [{ id: 'run:2', client: 'browser', at: 49900 }],
    renders: [{ id: 'run:2', client: 'browser', at: 50000, visible: true }],
  });
  assert.deepEqual([result.eligible, result.rendered, result.onTime, result.passed], [2, 1, 0, false]);
});
