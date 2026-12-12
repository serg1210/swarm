// Codex quota windows, read from its local session rollouts (~/.codex/sessions/**/rollout-*.jsonl).
// `codex exec --json` does not report rate limits, but token_count events in the rollout do.
// Only reads files under the sessions directory it is given; never touches auth.json.
import fs from 'node:fs';
import path from 'node:path';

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

// Passing now requests live Codex windows. Without it preserve the historical parser
// contract (including the shorter-first order for events with a single window).
export function parseRollout(text, { now } = {}) {
  let found = null;
  for (const line of String(text || '').split('\n')) {
    if (!line.trim()) continue;
    let obj;
    try { obj = JSON.parse(line); } catch { continue; }
    const rl = rateLimitsOf(obj);
    if (!rl || (now !== undefined && rl.limit_id && rl.limit_id !== 'codex')) continue;
    if (now !== undefined) {
      const age = now - Date.parse(obj.timestamp);
      if (!(age >= 0 && age <= MAX_AGE)) { found = null; continue; }
    }
    const wins = [window(rl.primary), window(rl.secondary)].filter(Boolean);
    if (wins.length || now !== undefined) found = wins;
  }
  if (!found) return null;
  if (now !== undefined) {
    const live = (minutes) => {
      const w = found.find(x => x.minutes === minutes && Date.parse(x.resetsAt) > now);
      return w ? { utilization: w.utilization, resetsAt: w.resetsAt } : null;
    };
    const fiveHour = live(300), weekly = live(10080);
    return fiveHour || weekly ? { status: 'allowed', fiveHour, weekly } : null;
  }
  found.sort((a, b) => a.minutes - b.minutes);
  const strip = (w) => (w ? { utilization: w.utilization, resetsAt: w.resetsAt } : null);
  return { status: 'allowed', fiveHour: strip(found[0]), weekly: strip(found[1]) };
}

export function latestRollout(dir) {
  let best = null;
  let bestTime = -Infinity;
  const walk = (d) => {
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile() && /^rollout-.*\.jsonl$/.test(e.name)) {
        let st;
        try { st = fs.statSync(p); } catch { continue; }
        if (st.mtimeMs > bestTime) { bestTime = st.mtimeMs; best = p; }
      }
    }
  };
  walk(dir);
  return best;
}

const MAX_AGE = 15 * 60_000;
const MAX_BYTES = 1024 * 1024;

/** Read only the end of the newest session. Never print, cache or transmit session text. */
export function readCodexQuota(dir, now = Date.now()) {
  let fd;
  try {
    if (!fs.lstatSync(dir).isDirectory()) return null;
    const file = latestRollout(dir);
    if (!file || !fs.realpathSync(file).startsWith(fs.realpathSync(dir) + path.sep)) return null;
    fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || !stat.size || now - stat.mtimeMs > MAX_AGE) return null;
    const buf = Buffer.alloc(Math.min(stat.size, MAX_BYTES));
    const start = stat.size - buf.length;
    const n = fs.readSync(fd, buf, 0, buf.length, start);
    const text = buf.toString('utf8', 0, n);
    if (start && !text.includes('\n')) return null;
    return parseRollout(start ? text.slice(text.indexOf('\n') + 1) : text, { now });
  } catch {
    return null;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}
