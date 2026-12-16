import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { accountQuota, readAccountQuota } from '../src/codex-limits.mjs';
import { probeQuota } from '../src/runners/codex.mjs';

const window = mins => ({ windowDurationMins: mins, usedPercent: 9, resetsAt: Math.floor(Date.now()/1000) + 600 });
const lite = { limitId: 'codex', planType: 'self_serve_business_prolite', primary: window(10080), secondary: null };
const account = { ordinaryUsageAllowed: true, rateLimitsByLimitId: { codex: lite } };

test('use the Codex bucket and honor account refusals even with low utilization', () => {
  const other = { ...lite, limitId: 'other' };
  const old = { rateLimits: { ...lite, planType: 'plus', secondary: window(300) } };
  assert.equal(accountQuota(old).fiveHour.utilization, 0.09);
  assert.equal(accountQuota({ ...account, rateLimits: other }).weeklyOnly, true);
  assert.equal(accountQuota({ ...old, rateLimitsByLimitId: { other } }), null);
  assert.equal(accountQuota({ rateLimits: other }), null);
  assert.equal(accountQuota({ ...account, ordinaryUsageAllowed: null }), null);
  assert.equal(accountQuota({ ...account, status: 'unknown' }), null);
  assert.equal(accountQuota({ rateLimitsByLimitId: { codex: { ...lite, status: 'unknown' } } }), null);
  assert.equal(accountQuota({ rateLimits: { ...lite, secondary: { ...window(300), status: 'unknown' } } }), null);
  assert.equal(accountQuota({ ...account, ordinaryUsageAllowed: false }).status, 'rejected');
  for (const refusal of [{ status: 'rejected' }, { primary: { ...lite.primary, status: 'rejected' } },
    { rateLimitReachedType: 'reached' }, { spendControlReached: true },
    { individualLimit: { remainingPercent: 0 } }]) {
    assert.equal(accountQuota({ rateLimits: { ...lite, ...refusal } }).status, 'rejected');
  }
  assert.equal(accountQuota({ rateLimits: { ...lite, secondary: undefined } }).weeklyOnly, undefined);
  assert.equal(accountQuota({ rateLimits: { ...lite, primary: { ...lite.primary, resetsAt: 0 } } }), null);
});

// Restore only the keys this fixture changes. Replacing process.env with a plain
// object can leave native executable lookup using the previous PATH on Linux.
function useStubEnv(t, root) {
  const before = { CODEX_HOME: process.env.CODEX_HOME, PATH: process.env.PATH };
  t.after(() => {
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  process.env.CODEX_HOME = root;
  process.env.PATH = root;
}

function stub(t, body) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'limits-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, 'codex'), '#!/bin/sh\n[ "$*" = app-server ] || exit 1\n' + body, { mode: 0o755 });
  return root;
}

test('guided cold start asks only for account limits, passive probes stay local', async t => {
  const root = stub(t, `read -r one; echo "$one" >> "$CODEX_HOME/log"
echo '{"method":"notice"}'
echo '{"id":1,"result":{}}'
read -r two; read -r three
echo "$two" >> "$CODEX_HOME/log"
echo "$three" >> "$CODEX_HOME/log"
echo '${JSON.stringify({ id: 2, result: account })}'
`);
  useStubEnv(t, root);
  assert.equal(await probeQuota(), null);
  const log = path.join(root, 'log');
  assert.equal(fs.existsSync(log), false);
  assert.equal((await probeQuota({ guided: true })).weeklyOnly, true);
  assert.deepEqual(fs.readFileSync(log, 'utf8').trim().split('\n').map(line => JSON.parse(line).method),
    ['initialize', 'initialized', 'account/rateLimits/read']);
  fs.mkdirSync(path.join(root, 'sessions'));
  fs.writeFileSync(path.join(root, 'sessions/rollout-local.jsonl'), JSON.stringify({
    timestamp: new Date().toISOString(), type: 'token_count', rate_limits: { status: 'rejected' },
  }));
  assert.equal((await probeQuota({ guided: true })).status, 'rejected');
  assert.equal(fs.readFileSync(log, 'utf8').trim().split('\n').length, 3);
});

test('a fresh local allowance cannot mask a denial on the active account', async t => {
  const root = stub(t, `read -r one; echo '{"id":1,"result":{}}'
read -r two; read -r three
echo '${JSON.stringify({ id: 2, result: { ...account, ordinaryUsageAllowed: false } })}'
`);
  useStubEnv(t, root);
  fs.mkdirSync(path.join(root, 'sessions'));
  fs.writeFileSync(path.join(root, 'sessions/rollout-local.jsonl'), JSON.stringify({
    timestamp: new Date().toISOString(), type: 'token_count',
    rate_limits: { limit_id: 'codex', plan_type: lite.planType, secondary: null,
      primary: { window_minutes: 10080, used_percent: 5, resets_at: lite.primary.resetsAt } },
  }));
  assert.equal((await probeQuota()).weeklyOnly, true);
  assert.equal((await probeQuota({ guided: true })).status, 'rejected');
  // A failed active-account probe must not fall back to the fresh allowance.
  fs.unlinkSync(path.join(root, 'codex'));
  assert.equal(await probeQuota({ guided: true }), null);
  assert.equal((await probeQuota()).weeklyOnly, true);
});

test('missing, unresponsive, malformed and failed servers stop safely', async t => {
  for (const body of ['exit 1', 'read -r one; read -r two', 'echo malformed', 'echo \'{"id":1,"error":"private"}\'',
    'while true; do echo 123456789012345678901234567890; done']) {
    const executable = path.join(stub(t, body), 'codex');
    assert.equal(await readAccountQuota({ executable, timeoutMs: 200, legacyFallback: accountQuota(account) }), null);
  }
  assert.equal(await readAccountQuota({ executable: path.join(stub(t, ''), 'missing') }), null);
});

test('legacy fallback only accepts the exact unknown account method, never an auth or parameter error', async t => {
  const local = accountQuota(account);
  const missing = 'Invalid request: unknown variant `account/rateLimits/read`, expected one of `initialize`';
  for (const [code, message, expected] of [
    [-32600, missing, local],
    [-32600, 'codex account authentication required to read rate limits', null],
    [-32600, 'Invalid request: unknown variant `invalid_parameter`', null],
    [-32600, 'Invalid request: unknown variant `account/rateLimits/readOther`', null],
    [-32602, missing, null],
  ]) {
    const root = stub(t, `read -r one; echo '{"id":1,"result":{}}'
read -r two; read -r three
echo '${JSON.stringify({ id: 2, error: { code, message } })}'
`);
    assert.equal(await readAccountQuota({ executable: path.join(root, 'codex'), legacyFallback: local }), expected);
  }
});
