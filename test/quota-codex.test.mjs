import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseRollout, latestRollout } from '../src/quota-codex.mjs';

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

test('latestRollout ignores non-rollout files and missing dirs', () => {
  assert.equal(latestRollout(path.join(os.tmpdir(), 'no-such-codex-sessions-dir')), null);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codex-unit-'));
  assert.equal(latestRollout(dir), null);
  fs.mkdirSync(path.join(dir, 'a/b'), { recursive: true });
  const f = path.join(dir, 'a/b/rollout-x.jsonl');
  fs.writeFileSync(f, '{}');
  fs.utimesSync(f, new Date(Date.now() - 60_000), new Date(Date.now() - 60_000));
  fs.writeFileSync(path.join(dir, 'a/rollout-y.json'), '{}');
  fs.writeFileSync(path.join(dir, 'auth.json'), '{}');
  assert.equal(latestRollout(dir), f);
});
