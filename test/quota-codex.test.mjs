import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import * as zlib from 'node:zlib';
import { parseRollout, latestRollout, normalizeCodexLimits, readCodexQuota } from '../src/quota-codex.mjs';

test('parseRollout reads payload and top-level token_count events, keeping the last one', () => {
  const text = [
    JSON.stringify({ type: 'event_msg', payload: { type: 'token_count', rate_limits: { primary: { used_percent: 50, window_minutes: 300, resets_at: 1794962400 } } } }),
    '{not json',
    JSON.stringify({ type: 'token_count', rate_limits: { primary: { used_percent: 20, window_minutes: 300 }, secondary: { used_percent: 30, window_minutes: 10080, resets_at: 1795291200 } } }),
    JSON.stringify({ type: 'token_count', rate_limits: null }),
    '',
  ].join('\n');
  const r = parseRollout(text);
  assert.deepEqual(r, {
    status: 'allowed',
    fiveHour: { utilization: 0.2, resetsAt: null },
    weekly: { utilization: 0.3, resetsAt: new Date(1795291200 * 1000).toISOString() },
  });
});

test('parseRollout returns null without rate limits', () => {
  assert.equal(parseRollout(''), null);
  assert.equal(parseRollout(undefined), null);
  assert.equal(parseRollout('garbage\n{"type":"event_msg","payload":{"type":"token_count","info":{}}}'), null);
});

test('latestRollout ignores non-rollout files and missing dirs', t => {
  assert.equal(latestRollout(path.join(os.tmpdir(), 'no-such-codex-sessions-dir')), null);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codex-unit-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert.equal(latestRollout(dir), null);
  fs.mkdirSync(path.join(dir, 'a/b'), { recursive: true });
  const f = path.join(dir, 'a/b/rollout-x.jsonl');
  fs.writeFileSync(f, '{}');
  fs.utimesSync(f, new Date(Date.now() - 60_000), new Date(Date.now() - 60_000));
  fs.writeFileSync(path.join(dir, 'a/rollout-y.json'), '{}');
  fs.writeFileSync(path.join(dir, 'auth.json'), '{}');
  assert.equal(latestRollout(dir), f);
  const linked = path.join(dir, 'linked');
  fs.symlinkSync(path.join(dir, 'a'), linked, 'dir');
  assert.equal(latestRollout(linked), null);
});

const now = Date.now();
const primary = Object.freeze({ window_minutes: 10080, resets_at: Math.floor(now / 1000) + 600, used_percent: 34 });
const limits = Object.freeze({ limit_id: 'codex', plan_type: 'self_serve_business_prolite', primary, secondary: null });
const weekly = { utilization: 0.34, resetsAt: new Date(primary.resets_at * 1000).toISOString() };
const event = (rate_limits, at = now) => JSON.stringify({
  timestamp: new Date(at).toISOString(), payload: { type: 'token_count', rate_limits },
});

test('only live parsing identifies the confirmed weekly-only Codex plan', () => {
  const expected = { status: 'allowed', fiveHour: null, weekly, weeklyOnly: true };
  for (const plan_type of [limits.plan_type, 'pro', 'team', 'unknown', undefined]) {
    assert.deepEqual(normalizeCodexLimits({ ...limits, plan_type }, now), expected);
  }
  assert.deepEqual(normalizeCodexLimits({ ...limits, primary: null, secondary: primary }, now), expected);
  assert.deepEqual(parseRollout(event(limits), { now }), expected);
  assert.deepEqual(parseRollout(event(limits)), { status: 'allowed', fiveHour: weekly, weekly: null });
  const dual = { ...limits, secondary: { ...primary, window_minutes: 300, used_percent: 9 } };
  assert.deepEqual(normalizeCodexLimits(dual, now), {
    status: 'allowed', fiveHour: { ...weekly, utilization: 0.09 }, weekly,
  });
});

test('ambiguous metadata and broken or expired windows never prove weekly-only quota', () => {
  for (const change of [
    { limit_id: undefined }, { limit_id: 'other' },
    { secondary: undefined }, { secondary: {} }, { secondary: { ...primary, window_minutes: 300, resets_at: 1 } },
    { secondary: primary, primary: undefined }, { status: 'unknown' },
    ...[{ resets_at: 1 }, { resets_at: String(primary.resets_at) }, { used_percent: -1 },
      { used_percent: '4' }, { window_minutes: 300 }, { window_minutes: '10080' },
    ].map(fields => ({ primary: { ...primary, ...fields } })),
  ]) {
    assert.equal(parseRollout(event({ ...limits, ...change }), { now })?.weeklyOnly, undefined);
  }
  for (const at of [now - 16 * 60_000, now + 1000]) {
    assert.equal(parseRollout(event(limits) + '\n' + event(limits, at), { now }), null);
  }
  for (const change of [{ status: 'rejected' }, { primary: { ...primary, status: 'rejected' } },
    { rate_limit_reached_type: 'rate_limit_reached' }]) {
    assert.deepEqual(parseRollout(event({ ...limits, ...change }), { now }),
      { status: 'rejected', fiveHour: null, weekly: null });
  }
});

function compress(input) {
  if (zlib.zstdCompressSync) return zlib.zstdCompressSync(input);
  const result = spawnSync('zstd', ['-q', '-c'], { input });
  if (result.error?.code === 'ENOENT') return null;
  assert.equal(result.status, 0);
  return result.stdout;
}

// One zstd frame of 1 MiB of 'x', made with `zstd -19`. Frames concatenate, so big archives are built
// from it: piping megabytes through spawnSync (Node without native zstd) sometimes deadlocked Node 23.
const mib = Buffer.from('KLUv/QRoTAAACHgBAPz/ORACAgAQeAIAEHgCABB4AgAQeAIAEHgCABB4AwAQePzz2tE=', 'base64');

test('the newest rollout wins across both formats, with no fallback on corruption or oversized data', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codex-zstd-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const plain = path.join(dir, 'rollout-a.jsonl'), archive = path.join(dir, 'rollout-b.jsonl.zst');
  const older = new Date(now - 60_000);
  fs.writeFileSync(plain, event({ ...limits, limit_id: undefined }));
  fs.utimesSync(plain, older, older);
  fs.writeFileSync(archive, event(limits));
  assert.equal(latestRollout(dir), archive);
  assert.equal(readCodexQuota(dir, now), null);
  fs.unlinkSync(archive);
  fs.symlinkSync(plain, archive);
  assert.equal(latestRollout(dir), plain);
  fs.unlinkSync(archive);
  const tail = compress('\n' + event(limits));
  if (!tail) return t.diagnostic('No local zstd decoder available');
  const data = Buffer.concat([mib, tail]);
  fs.writeFileSync(archive, data);
  assert.deepEqual(readCodexQuota(dir, now), { status: 'allowed', fiveHour: null, weekly, weeklyOnly: true });
  fs.truncateSync(archive, 8 * 2 ** 20 + 1);
  assert.equal(readCodexQuota(dir, now), null);
  fs.writeFileSync(archive, data);
  fs.utimesSync(archive, new Date(now - 120_000), new Date(now - 120_000));
  assert.deepEqual(readCodexQuota(dir, now), { status: 'allowed', fiveHour: null, weekly });
  for (const invalid of [data.subarray(0, -1), Buffer.concat([data, Buffer.from('trailing garbage')]),
    Buffer.concat([...Array(16).fill(mib), tail])]) {
    fs.writeFileSync(archive, invalid);
    assert.equal(readCodexQuota(dir, now), null);
  }
});
