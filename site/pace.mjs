// Shared by Pages and the CLI. See docs/PACE.md: rolling counts that only grow, no averages or trends.
import { completions } from './forecast.mjs';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export function ago(minutes) {
  if (!Number.isFinite(minutes)) return null;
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

/** Pace from the same history entries as forecast(). Pass one `now` per render. */
export function pace({ history = [], now = new Date() }) {
  const end = new Date(now).getTime();
  const records = completions(history, end);
  const hours = Array(24).fill(0);
  for (const r of records) {
    const slice = Math.floor((end - r.time) / HOUR);
    if (slice < 24) hours[23 - slice]++;
  }
  const hour = hours[23];
  const day = hours.reduce((a, b) => a + b, 0);
  const total = records.length;
  const last = records.at(-1);
  const lastMinutes = last ? Math.floor((end - last.time) / MINUTE) : null;
  let i = hours[23] ? 23 : 22, streakHours = 0;
  while (i >= 0 && hours[i]) { streakHours++; i--; }
  let bestHour = 0;
  for (let a = 0, b = 0; a < records.length; a++) {
    while (b < records.length && records[b].time - records[a].time < HOUR) b++;
    bestHour = Math.max(bestHour, b - a);
  }
  const leads = records.map(r => (r.time - Date.parse(r.claimedAt)) / HOUR).filter(h => Number.isFinite(h) && h >= 0);
  const leadHours = leads.length ? Math.round(median(leads) * 10) / 10 : null;
  const agentsToday = new Set(records.filter(r => end - r.time < 24 * HOUR && typeof r.who === 'string' && r.who).map(r => r.who)).size;
  const lastText = ago(lastMinutes);
  let text = 'No merges yet';
  if (total) {
    text = hour ? `${hour} merged in the last hour` : `last merge ${lastText}`;
    if (day > hour) text += `, ${day} in 24 hours`;
    if (total > day) text += `, ${total} since launch`;
  }
  return {
    hour, day, total, since: records.length ? new Date(records[0].time).toISOString() : null,
    lastMinutes, lastText, hours, streakHours, bestHour, leadHours, agentsToday, text,
  };
}
