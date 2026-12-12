import test from 'node:test';
import assert from 'node:assert/strict';
import { paceAllowance, WINDOW_HOURS } from '../src/pacing.mjs';
import { quotaDecision } from '../src/cli.mjs';
import { buildBriefing } from '../src/briefing.mjs';

const now = new Date('2026-12-11T17:20:00Z');
const at = (hours) => new Date(now.getTime() + hours * 3_600_000).toISOString();
const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-6, `${label}: ${actual} is not ${expected}`);

test('window lengths', () => {
  assert.deepEqual(WINDOW_HOURS, { weekly: 168, fiveHour: 5 });
});

test('a heavy week near its end leaves a little; a fresh 5-hour window is held back by the prior', () => {
  // 75% of the week used, 26 hours to go; 5-hour window just started.
  const a = paceAllowance({ weekly: { utilization: 0.75, resetsAt: at(26) }, fiveHour: { utilization: 0, resetsAt: at(5) } }, { now });
  assert.equal(a.known, true);
  near(a.byWindow.weekly.resetsInHours, 26, 'weekly r');
  near(a.byWindow.weekly.projected, 0.75 + (0.75 / 142) * 26 * 1.25, 'weekly projected');
  near(a.byWindow.weekly.fraction, 1 - (0.75 + (0.75 / 142) * 26 * 1.25) - 0.05, 'weekly fraction');
  near(a.byWindow.fiveHour.projected, 0.875, 'five-hour projected');
  near(a.byWindow.fiveHour.fraction, 0.075, 'five-hour fraction');
  near(a.fraction, a.byWindow.weekly.fraction, 'overall');
  assert.equal(a.limiting, 'weekly');
});

test('light use close to the reset frees most of the week; early in the week it does not', () => {
  const late = paceAllowance({ weekly: { utilization: 0.3, resetsAt: at(12) } }, { now });
  near(late.fraction, 1 - (0.3 + (0.7 / 168) * 12 * 1.25) - 0.05, 'late');
  assert.ok(late.fraction > 0.55);
  const early = paceAllowance({ weekly: { utilization: 0.05, resetsAt: at(160) } }, { now });
  near(early.fraction, 1 - (0.05 + (0.7 / 168) * 160 * 1.25) - 0.05, 'early');
  assert.ok(early.fraction < 0.1);
  const old = quotaDecision({ status: 'allowed', weekly: { utilization: 0.05, resetsAt: at(160) } }, { now });
  assert.equal(old.go, true, 'without pace the old rule still says go');
});

test('a heavy pace gives nothing, the reserve stays a floor, and values are clamped', () => {
  const heavy = paceAllowance({ weekly: { utilization: 0.6, resetsAt: at(84) } }, { now });
  assert.equal(heavy.byWindow.weekly.projected, 1);
  assert.equal(heavy.fraction, 0);
  const floor = paceAllowance({ weekly: { utilization: 0.5, resetsAt: at(0.5) } }, { now, reserve: 0.45 });
  near(floor.fraction, 0.05, 'reserve floor');
  const odd = paceAllowance({ weekly: { utilization: 1.4, resetsAt: at(500) } }, { now });
  assert.equal(odd.byWindow.weekly.used, 1);
  assert.equal(odd.byWindow.weekly.resetsInHours, 168);
  assert.equal(odd.fraction, 0);
});

test('the tighter window limits, and unusable windows are skipped', () => {
  const a = paceAllowance({ weekly: { utilization: 0.3, resetsAt: at(12) }, fiveHour: { utilization: 0.5, resetsAt: at(1) } }, { now });
  near(a.byWindow.fiveHour.fraction, 1 - (0.5 + (0.7 / 5) * 1 * 1.25) - 0.05, 'five-hour');
  assert.equal(a.limiting, 'fiveHour');
  near(a.fraction, a.byWindow.fiveHour.fraction, 'overall');
  for (const rl of [null, undefined, {}, { weekly: { utilization: 0.4 } }, { weekly: { utilization: null, resetsAt: at(3) } }, { weekly: { utilization: 0.4, resetsAt: 'soon' } }]) {
    const x = paceAllowance(rl, { now });
    assert.equal(x.known, false);
    assert.equal(x.fraction, null);
    assert.equal(x.limiting, null);
    assert.deepEqual(x.byWindow, {});
  }
});

test('quotaDecision paces only when asked', () => {
  const heavy = { status: 'allowed', weekly: { utilization: 0.6, resetsAt: at(84) } };
  assert.equal(quotaDecision(heavy, { now }).go, true);
  assert.equal(quotaDecision(heavy, { now }).allowance, undefined);
  const paced = quotaDecision(heavy, { now, pace: true });
  assert.equal(paced.go, false);
  assert.match(paced.reason, /weekly/);
  assert.equal(paced.allowance.fraction, 0);
  const five = quotaDecision({ status: 'allowed', weekly: { utilization: 0.3, resetsAt: at(12) }, fiveHour: { utilization: 0.85, resetsAt: at(2) } }, { now, pace: true, reserve: 0.1 });
  assert.equal(five.go, false);
  assert.match(five.reason, /5-hour/);
  const fine = quotaDecision({ status: 'allowed', weekly: { utilization: 0.3, resetsAt: at(12) } }, { now, pace: true });
  assert.equal(fine.go, true);
  assert.equal(fine.allowance.limiting, 'weekly');
  assert.equal(quotaDecision({ status: 'rejected' }, { now, pace: true }).go, false);
  assert.equal(quotaDecision(null, { now, pace: true }).go, true);
});

test('the briefing shows the paced amount', () => {
  const rateLimit = { weekly: { utilization: 0.75, resetsAt: at(26) }, fiveHour: { utilization: 0, resetsAt: at(5) } };
  const allowance = paceAllowance(rateLimit, { now });
  const b = buildBriefing({ rateLimit, decision: { go: true }, allowance, registry: [], chosen: ['acme/tools#core'], tasksByRepo: { 'acme/tools': [{ project: 'core', projectName: 'Acme core', ref: 'core/a', title: 'Do a', size: 'S', state: 'open' }] }, now });
  assert.equal(b.quota.weekly.swarmCanUsePct, 3);
  assert.equal(b.quota.fiveHour.swarmCanUsePct, 8);
  assert.equal(b.steps[1], 'Contributing 8% quota, expires in 5h 0m');
  const plain = buildBriefing({ rateLimit, decision: { go: true }, registry: [], chosen: ['acme/tools#core'], tasksByRepo: {}, now });
  assert.equal(plain.quota.weekly.swarmCanUsePct, 5);
});
