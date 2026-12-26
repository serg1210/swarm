// Shared by Pages and the CLI. See docs/FORECAST.md for the model and its limits.
const HOUR = 3_600_000;
const WINDOW = 14 * 24;
const DECAY = Math.log(2) / 3;
export const SIZE_WEIGHT = Object.freeze({ S: 1, M: 2, L: 3 });
const weight = (task) => Object.hasOwn(SIZE_WEIGHT, task.size) ? SIZE_WEIGHT[task.size] : 2;

export function inWords(hours) {
  if (hours == null) return null;
  if (hours <= 0) return 'now';
  if (hours <= 1) return 'within the hour';
  if (hours < 1.5) return 'in about 1 hour';
  if (hours < 36) return `in about ${Math.round(hours)} hours`;
  const days = Math.round(hours / 24);
  return days < 21 ? `in about ${days} days` : `in about ${Math.round(days / 7)} weeks`;
}

// Every completed task contributes once, even if multiple workers submitted it.
// Callers replace receipt times with confirmed merge times before invoking the model.
export function completions(history, now) {
  const first = new Map();
  const end = new Date(now).getTime();
  for (const entry of history) {
    const time = Date.parse(entry?.mergedAt);
    if (!Number.isFinite(time) || time > end || !entry.ref) continue;
    if (!first.has(entry.ref) || time < first.get(entry.ref).time) first.set(entry.ref, { ...entry, time });
  }
  return [...first.values()].sort((a, b) => a.time - b.time);
}

function median(values) {
  values.sort((a, b) => a - b);
  const i = Math.floor(values.length / 2);
  return values.length % 2 ? values[i] : (values[i - 1] + values[i]) / 2;
}

const result = (likely, conservative, basis) => ({
  likely, conservative, likelyText: inWords(likely), conservativeText: inWords(conservative), basis,
});

/**
 * Time in hours to finish remaining tasks. The quantiles are analytic, so no sampling
 * or seed is needed. Pass the same clock to each milestone in a render.
 */
export function forecast({ tasks = [], history = [], now = new Date() }) {
  if (!tasks.length) return result(0, 0, ['All tasks merged.']);
  const end = new Date(now).getTime();
  const records = completions(history, end);
  const recent = records.filter((r) => end - r.time < WINDOW * HOUR);
  if (!recent.length) return result(null, null, ['No merges in the last 14 days.']);

  const hours = Math.min(WINDOW, Math.max(24, Math.ceil((end - records[0].time) / HOUR)));
  const durations = [[], [], [], []];
  let units = 0, fastUnits = 0, support = 0, burst = 0;
  for (const r of recent) {
    const size = weight(r);
    const age = (end - r.time) / HOUR;
    const influence = Math.exp(-DECAY * age);
    units += size;
    fastUnits += size * influence;
    support += influence;
    if (age <= 2) burst++;
    const duration = (r.time - Date.parse(r.claimedAt)) / HOUR;
    if (duration > 0) durations[size].push(duration);
  }
  // Integrate the decay over elapsed time, including hours with zero merges.
  const fast = fastUnits * DECAY / (1 - Math.exp(-DECAY * hours));
  const rate = (support * fast + 2 * units / hours) / (support + 2);
  const typical = durations.map((v, i) => v.length ? median(v) : 6 * i);
  let remaining = 0, reviews = 0, working = 0;
  for (const t of tasks) {
    const size = weight(t);
    const age = Math.max(0, (end - Date.parse(t.since)) / HOUR || 0);
    const discount = t.state === 'review' ? 0.65 : t.state === 'working' ? 0.25 : 0;
    if (t.state === 'review') reviews++;
    if (t.state === 'working') working++;
    remaining += size * (1 - discount * 2 ** (-age / typical[size]));
  }
  const count = burst || recent.length;
  const basis = [`${count} task${count === 1 ? '' : 's'} merged in the last ${burst ? '2 hours' : '14 days'}.`];
  if (reviews || working) basis.push(`${reviews} in review, ${working} in progress.`);
  const likely = remaining / rate;
  const sigma = 0.45 + 1 / Math.sqrt(recent.length);
  return result(likely, likely * Math.exp(1.0364 * sigma), basis);
}
