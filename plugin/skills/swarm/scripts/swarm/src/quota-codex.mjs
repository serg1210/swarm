// Codex quota windows, read from local session rollouts (.jsonl or .jsonl.zst).
// `codex exec --json` does not report rate limits, but token_count events in the rollout do.
// Only reads files under the sessions directory it is given; never touches auth.json.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import * as zlib from 'node:zlib';

function window(w) {
  if (!w || typeof w !== 'object' || !Number.isFinite(w.used_percent) || w.used_percent < 0) return null;
  const secs = Number(w.resets_at);
  const resetsAt = w.resets_at != null && Number.isFinite(secs) && Math.abs(secs) <= 8.64e12 ? new Date(secs * 1000).toISOString() : null;
  return { minutes: Number.isFinite(Number(w.window_minutes)) ? Number(w.window_minutes) : Infinity,
    utilization: w.used_percent / 100, resetsAt };
}

function rateLimitsOf(obj) {
  if (!obj || typeof obj !== 'object') return null;
  for (const ev of [obj, obj.payload]) {
    if (ev && typeof ev === 'object' && ev.type === 'token_count' && ev.rate_limits && typeof ev.rate_limits === 'object') {
      return ev.rate_limits;
    }
  }
  return null;
}

/** Normalize a fresh Codex rate_limits object, from a rollout or the app server. */
export function normalizeCodexLimits(rl, now = Date.now()) {
  if (!rl || (rl.limit_id != null && rl.limit_id !== 'codex')) return null;
  if (rl.rate_limit_reached_type != null || rl.ordinary_usage_allowed === false ||
      rl.spend_control_reached === true || rl.individual_limit?.remaining_percent <= 0 ||
      [rl, rl.primary, rl.secondary].some(x => x?.status === 'rejected')) {
    return { status: 'rejected', fiveHour: null, weekly: null };
  }
  const wins = [window(rl.primary), window(rl.secondary)].filter(Boolean);
  const live = (minutes) => {
    const w = wins.find(x => x.minutes === minutes && Date.parse(x.resetsAt) > now);
    return w ? { utilization: w.utilization, resetsAt: w.resetsAt } : null;
  };
  const fiveHour = live(300), weekly = live(10080);
  if (!fiveHour && !weekly) return null;
  const result = { status: 'allowed', fiveHour, weekly };
  // A missing or unusable secondary on a dual-window plan is not proof of weekly-only quota.
  const single = rl.secondary === null ? rl.primary : rl.primary === null ? rl.secondary : null;
  if (weekly && rl.limit_id === 'codex' && rl.plan_type === 'self_serve_business_prolite'
      && single?.window_minutes === 10080 && Number.isFinite(single.resets_at)
      && [rl, single].every(x => x.status == null || x.status === 'allowed')) {
    result.weeklyOnly = true;
  }
  return result;
}

// Passing now requests live Codex windows. Without it preserve the historical parser
// contract (including the shorter-first order for events with a single window).
export function parseRollout(text, { now } = {}) {
  let found = null;
  for (const line of String(text || '').split('\n')) {
    if (!line.trim()) continue;
    let obj;
    try { obj = JSON.parse(line); } catch { continue; }
    const rl = rateLimitsOf(obj);
    if (!rl || (now !== undefined && rl.limit_id != null && rl.limit_id !== 'codex')) continue;
    if (now !== undefined) {
      const age = now - Date.parse(obj.timestamp);
      found = age >= 0 && age <= MAX_AGE ? normalizeCodexLimits(rl, now) : null;
      continue;
    }
    const wins = [window(rl.primary), window(rl.secondary)].filter(Boolean);
    if (wins.length) found = wins;
  }
  if (now !== undefined || !found) return found;
  found.sort((a, b) => a.minutes - b.minutes);
  const strip = (w) => (w ? { utilization: w.utilization, resetsAt: w.resetsAt } : null);
  return { status: 'allowed', fiveHour: strip(found[0]), weekly: strip(found[1]) };
}

export function latestRollout(dir) {
  try { if (!fs.lstatSync(dir).isDirectory()) return null; } catch { return null; }
  let best = null;
  let bestTime = -Infinity;
  const walk = (d) => {
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile() && /^rollout-.*\.jsonl(?:\.zst)?$/.test(e.name)) {
        let st;
        try { st = fs.lstatSync(p); } catch { continue; }
        if (st.isFile() && st.mtimeMs > bestTime) { bestTime = st.mtimeMs; best = p; }
      }
    }
  };
  walk(dir);
  return best;
}

const MAX_AGE = 15 * 60_000;
const MAX_BYTES = 1024 * 1024;
const MAX_COMPRESSED = 8 * MAX_BYTES;
const MAX_DECOMPRESSED = 16 * MAX_BYTES;

// A zstd frame must be read from the start. Cap both the decoder window and
// the output, then parse the same bounded tail as an uncompressed rollout.
function decompress(input) {
  if (zlib.zstdDecompressSync) {
    const { buffer, engine } = zlib.zstdDecompressSync(input, {
      maxOutputLength: MAX_DECOMPRESSED, info: true,
      params: { [zlib.constants.ZSTD_d_windowLogMax]: 24 },
    });
    return engine.bytesWritten === input.length ? buffer : null;
  }
  // Older Node releases lack native zstd. Use stdin only, never a shell or a session path.
  const result = spawnSync('zstd', ['-q', '-d', '-c', '-M16MB'], {
    input, maxBuffer: MAX_DECOMPRESSED, timeout: 2000, windowsHide: true,
    env: { PATH: process.env.PATH },
  });
  return !result.error && result.status === 0 ? result.stdout : null;
}

/** Parse only the tail of the newest session. Never print, cache or transmit session text. */
export function readCodexQuota(dir, now = Date.now()) {
  let fd;
  try {
    const file = latestRollout(dir);
    if (!file || !fs.realpathSync(file).startsWith(fs.realpathSync(dir) + path.sep)) return null;
    fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || !stat.size || now - stat.mtimeMs > MAX_AGE) return null;
    const compressed = file.endsWith('.zst');
    if (compressed && stat.size > MAX_COMPRESSED) return null;
    const buf = Buffer.alloc(compressed ? stat.size : Math.min(stat.size, MAX_BYTES));
    const start = stat.size - buf.length;
    if (fs.readSync(fd, buf, 0, buf.length, start) !== buf.length) return null;
    const data = compressed ? decompress(buf) : buf;
    if (!data) return null;
    const offset = Math.max(0, data.length - MAX_BYTES);
    const text = data.toString('utf8', offset);
    if (start || offset) {
      const newline = text.indexOf('\n');
      return newline < 0 ? null : parseRollout(text.slice(newline + 1), { now });
    }
    return parseRollout(text, { now });
  } catch {
    return null;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}
