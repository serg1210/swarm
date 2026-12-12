// Codex quota windows, read from its local session rollouts (~/.codex/sessions/**/rollout-*.jsonl).
// `codex exec --json` does not report rate limits, but token_count events in the rollout do.
// Only reads files under the sessions directory it is given; never touches auth.json.
import fs from 'node:fs';
import path from 'node:path';

function window(w) {
  if (!w || typeof w !== 'object' || typeof w.used_percent !== 'number') return null;
  const secs = Number(w.resets_at);
  const resetsAt = w.resets_at != null && Number.isFinite(secs) ? new Date(secs * 1000).toISOString() : null;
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

export function parseRollout(text) {
  let found = null;
  for (const line of String(text || '').split('\n')) {
    if (!line.trim()) continue;
    let obj;
    try { obj = JSON.parse(line); } catch { continue; }
    const rl = rateLimitsOf(obj);
    if (!rl) continue;
    const wins = [window(rl.primary), window(rl.secondary)].filter(Boolean);
    if (wins.length) found = wins;
  }
  if (!found) return null;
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
