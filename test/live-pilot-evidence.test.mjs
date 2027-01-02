import test from 'node:test';
import assert from 'node:assert/strict';
import { auditDelivery, auditRecovery, compareParticipation } from '../src/activity-audit.mjs';

const browser = { id: 'browser', visible: true, connected: true };

function trace(n) {
  const ids = Array.from({ length: n }, (_, i) => 'test:' + (i + 1));
  return {
    synchronized: true,
    emissions: ids.map((id, i) => ({
      id, at: new Date(1000).toISOString(), host: 'shell', provider: 'Codex', clients: [browser],
      type: i === 0 ? 'start' : i === n - 1 ? 'end' : 'transition',
    })),
    accepted: ids.map(id => ({ id, acceptedAt: 1010 })),
    receipts: ids.map(id => ({ id, client: browser.id, at: 1020 })),
    renders: ids.map(id => ({ id, client: browser.id, at: 6000, visible: true })),
  };
}

test('five seconds is inclusive, and the denominator contains absent terminal events', () => {
  const run = trace(20);
  run.renders.pop();
  const result = auditDelivery(run);
  assert.equal(result.rate, .95);
  assert.equal(result.passed, true);
  assert.deepEqual(result.misses, [{ id: 'test:20', client: 'browser', problem: 'render' }]);
  run.renders[0].at++;
  assert.equal(auditDelivery(run).passed, false);
});

test('eligibility freezes before disconnect, and a retry or heartbeat contributes no extra rows', () => {
  const run = trace(2);
  run.emissions[0].clients.push({ ...browser, id: 'later-offline' },
    { ...browser, id: 'hidden', visible: false }, { ...browser, id: 'offline', connected: false });
  run.emissions[1].host = 'connector';
  run.emissions[1].provider = 'Claude';
  run.emissions.push({ ...run.emissions[0], at: 7000, clients: [] }, { type: 'heartbeat' });
  run.renders.push({ ...run.renders[0], at: 9000 });
  const result = auditDelivery(run);
  assert.equal(result.eligible, 3);
  assert.equal(result.accepted, 3);
  assert.equal(result.rendered, 2);
  assert.deepEqual(result.groups.map(g => [g.host, g.provider, g.rate]), [['shell', 'Codex', .5], ['connector', 'Claude', 1]]);
  assert.equal(result.misses[0].client, 'later-offline');
  assert.throws(() => auditDelivery({ ...run, emissions: [{ ...run.emissions[0], clients: [{ id: 'a' }] }] }), /eligibility/);
});

test('match all stages by event and browser without inferring a render from a delivery', () => {
  const run = trace(5);
  run.accepted.shift();
  run.receipts[1].client = 'other';
  run.renders[2].visible = false;
  run.renders[3].at = 1015;
  run.renders.reverse();
  const result = auditDelivery(run);
  assert.deepEqual(result.misses.map(m => m.problem), ['acceptance', 'receipt', 'render', 'clock']);
  assert.equal(result.onTime, 1);
  assert.equal(auditDelivery({ ...run, synchronized: false }).passed, null);
  assert.equal(auditDelivery(trace(0)).rate, null);
  assert.throws(() => auditDelivery({ ...run, renders: [{ ...run.renders[0], at: 'yesterday' }] }), /time/);
});

test('recovery measures exact history and catch-up, excluding planned disconnects from speed', () => {
  const expected = ['a:1', 'b:1', 'a:2', 'b:2'];
  const run = { synchronized: true, expected, recovered: expected, reconnectedAt: 4000, caughtUpAt: 10500 };
  assert.equal(auditRecovery(run).catchUpMs, 6500);
  for (const recovered of [expected.slice(1), [...expected, 'a:2'], [...expected].reverse()]) {
    assert.equal(auditRecovery({ ...run, recovered }).passed, false);
  }
  assert.equal(auditRecovery({ ...run, expired: true }).passed, false);
  assert.equal(auditRecovery({ ...run, caughtUpAt: 3999 }).passed, false);
  assert.equal(auditRecovery({ ...run, expected: [], recovered: [] }).passed, null);
});

test('visitor outcomes require separate consented, mature cohorts with valid denominators', () => {
  const cohort = {
    source: 'consented-visitors', windowClosed: true, understood5s: { yes: 5, total: 10 },
    firstTask: { yes: 10, total: 100 }, firstPR7d: { yes: 6, total: 100 },
    returnedDay7: { yes: 10, total: 100 }, falseActivity: { yes: 2, total: 100 },
    unintendedStarts: { yes: 0, total: 0 }, privateNote: 'never return this field',
  };
  const result = compareParticipation({ github: cohort, pilot: { ...cohort, firstTask: { yes: 20, total: 100 } } });
  assert.equal(result.differences.firstTask, .1);
  assert.equal(result.differences.unintendedStarts, null);
  assert.equal(result.decision, 'review required');
  assert.doesNotMatch(JSON.stringify(result), /privateNote|never return/);
  const [lower, upper] = result.github.understood5s.interval;
  assert.ok(lower > .23 && lower < .24 && upper > .76 && upper < .77);
  for (const pilot of [null, { ...cohort, source: 'synthetic' }, { ...cohort, windowClosed: false }]) {
    assert.equal(compareParticipation({ github: cohort, pilot }).differences.firstTask, null);
  }
  assert.throws(() => compareParticipation({ pilot: { ...cohort, firstTask: { yes: 3, total: 2 } } }), /count/);
});
