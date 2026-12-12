import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { probeQuota } from '../src/runners/codex.mjs';
import { quotaDecision } from '../src/cli.mjs';
import { readCodexQuota } from '../src/quota-codex.mjs';

const now = Date.now();
const win = (minutes, used, seconds = 600) => ({ window_minutes: minutes, used_percent: used, resets_at: Math.floor(now / 1000) + seconds });
const event = (primary, secondary, at = now, id = 'codex') => JSON.stringify({
  timestamp: new Date(at).toISOString(),
  payload: { type: 'token_count', rate_limits: { primary, secondary, limit_id: id } },
});

test('Codex reads its own current windows locally and trips the reserve in the runner', async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'codex-windows-'));
  const old = process.env.CODEX_HOME;
  process.env.CODEX_HOME = home;
  t.after(() => {
    if (old === undefined) delete process.env.CODEX_HOME;
    else process.env.CODEX_HOME = old;
    fs.rmSync(home, { recursive: true, force: true });
  });
  const dir = path.join(home, 'sessions');
  const file = path.join(dir, 'rollout-a.jsonl');
  assert.equal(await probeQuota(), null);
  fs.mkdirSync(dir);
  fs.writeFileSync(file, ['x'.repeat(2 ** 20), event(win(10080, 87), win(300, 10)), event(win(300, 1), null, now, 'other')].join('\n'));
  const data = await probeQuota();
  assert.equal(data.fiveHour.utilization, .1);
  assert.equal(data.weekly.utilization, .87);
  assert.equal(quotaDecision(data).go, false);
  fs.writeFileSync(file, event(win(300, 99, -1), win(10080, 55)));
  assert.equal(readCodexQuota(dir, now).fiveHour, null);
  assert.equal(readCodexQuota(dir, now).weekly.utilization, .55);
  for (const sample of [event(win(300, 2), null, now - 16 * 60000), event(win(300, 2, -1)), event(win(300, 2, 1e18)), 'broken']) {
    fs.writeFileSync(file, sample);
    assert.equal(readCodexQuota(dir, now), null);
  }
  fs.unlinkSync(file);
  fs.writeFileSync(path.join(home, 'outside'), event(win(300, 3)));
  fs.symlinkSync(path.join(home, 'outside'), file);
  assert.equal(await probeQuota(), null);
});
