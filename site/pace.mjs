// Shared by Pages and the CLI. See docs/PACE.md for the definitions and why they look this way.
import { completions } from './forecast.mjs';

const MINUTE = 60_000;
const HOUR = 3_600_000;

/** Whole minutes as words: `just now`, `12 min ago`, `5 h ago`, `3 days ago`. */
export function ago(minutes) {
  if (minutes == null) return null;
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${Math.floor(minutes)} min ago`;
  if (minutes < 48 * 60) return `${Math.floor(minutes / 60)} h ago`;
  return `${Math.floor(minutes / 1440)} days ago`;
}

function median(values) {
  values.sort((a, b) => a - b);
  const i = Math.floor(values.length / 2);
  return values.length % 2 ? values[i] : (values[i - 1] + values[i]) / 2;
}

/**
 * Counts that only grow, in rolling windows ending at `now`. Pass one clock per render so every
 * reader sees the same numbers. history: [{ ref, size, mergedAt, claimedAt?, who? }].
 */
export function pace({ history = [], now = new Date() }) {
  const end = new Date(now).getTime();
  const records = completions(history, end);
  // Slice 0 is the 60 minutes ending at now, slice 1 the hour before, and so on.
  const slice = (r) => Math.floor((end - r.time) / HOUR);
  const hours = Array(24).fill(0);
  const filled = new Set();
  for (const r of records) {
    const s = slice(r);
    filled.add(s);
    if (s < 24) hours[23 - s]++;
  }
  const recent = records.filter((r) => slice(r) === 0);
  const today = records.filter((r) => end - r.time < 24 * HOUR);
  const hour = recent.length, day = today.length, total = records.length;
  const last = records[total - 1];
  const lastMinutes = last ? Math.floor((end - last.time) / MINUTE) : null;
  const lastText = ago(lastMinutes);

  let streakHours = 0;
  for (let s = filled.has(0) ? 0 : 1; filled.has(s); s++) streakHours++;

  let bestHour = 0;
  for (let i = 0, j = 0; i < total; i++) {
    while (j < total && records[j].time - records[i].time < HOUR) j++;
    bestHour = Math.max(bestHour, j - i);
  }

  const leads = records
    .map((r) => (r.time - Date.parse(r.claimedAt)) / HOUR)
    .filter((h) => Number.isFinite(h) && h >= 0);
  const leadHours = leads.length ? Math.round(median(leads) * 10) / 10 : null;
  const agentsToday = new Set(today.map((r) => r.who).filter((w) => typeof w === 'string' && w)).size;

  let text = 'No merges yet';
  if (total) {
    text = hour ? `${hour} merged in the last hour` : `last merge ${lastText}`;
    if (day > hour) text += `, ${day} in 24 hours`;
    if (total > day) text += `, ${total} since launch`;
  }
  return {
    hour, day, total, since: total ? new Date(records[0].time).toISOString() : null,
    lastMinutes, lastText, hours, streakHours, bestHour, leadHours, agentsToday, text,
  };
}
