// Progress toward the next release, not toward an ever-growing backlog.
//
// A project lists its milestones in project.json, each with a fixed set of tasks and one line on
// what reaching it gives users. The set is the scope: new tasks go to the backlog or a later
// milestone, so "75%" keeps meaning 75% of what this release promised. project.json is protected
// from contributions, so changing a milestone's scope is a maintainer's reviewed commit.

import { forecast, SIZE_WEIGHT } from './forecast.mjs';
export { inWords, SIZE_WEIGHT } from './forecast.mjs';
const weight = (task) => SIZE_WEIGHT[task?.size] ?? 2;

/**
 * Milestones of one project with their progress, in the order listed.
 * project: { tasks: [{ id, ref, title, size, outcome? }], milestones?: [{ id, title, benefit, tasks: [id], target? }] }
 * state:   (task) => 'done' | 'review' | 'working' | 'open'
 */
export function milestoneProgress(project, state) {
  const byId = new Map((project.tasks || []).map((t) => [t.id, t]));
  const list = Array.isArray(project.milestones) ? project.milestones.filter((m) => m && typeof m === 'object') : [];
  return list.map((m) => {
    const tasks = (Array.isArray(m.tasks) ? m.tasks : []).map((id) => byId.get(id)).filter(Boolean).map((t) => ({ ...t, state: state(t) }));
    const sum = (pick) => tasks.filter(pick).reduce((n, t) => n + weight(t), 0);
    const weightTotal = sum(() => true);
    const weightDone = sum((t) => t.state === 'done');
    const done = tasks.filter((t) => t.state === 'done').length;
    return {
      id: m.id,
      title: m.title || m.id,
      benefit: m.benefit || '',
      target: m.target || null,
      tasks: tasks.map((t) => ({ ref: t.ref, title: t.title, outcome: t.outcome ?? null, size: t.size, state: t.state, ...(t.since && { since: t.since }) })),
      total: tasks.length,
      done,
      inReview: tasks.filter((t) => t.state === 'review').length,
      weightTotal,
      weightDone,
      percent: weightTotal ? Math.floor((weightDone / weightTotal) * 100) : 0,
      complete: tasks.length > 0 && done === tasks.length,
    };
  });
}

/** Merges per hour over the last `hours` hours, oldest first, idle hours included. */
export function throughputSamples(timestamps, { now = new Date(), hours = 14 * 24 } = {}) {
  const end = new Date(now).getTime();
  const samples = new Array(hours).fill(0);
  for (const ts of timestamps) {
    const age = (end - Date.parse(ts)) / 3_600_000;
    if (age >= 0 && age < hours) samples[hours - 1 - Math.floor(age)]++;
  }
  return samples;
}

/** A small seeded generator, so the same data always gives the same forecast. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Hours until `remaining` more tasks are merged, simulated from the hourly samples.
 * Returns null when there is no pace to go on (no merges in the window), `{ likely: 0,
 * conservative: 0 }` when nothing remains, and otherwise the 50th and 85th percentile hours.
 * A future that does not finish within `maxHours` counts as `maxHours`.
 */
export function forecastHours(remaining, samples, { trials = 1000, maxHours = 24 * 120, seed = 7 } = {}) {
  if (remaining <= 0) return { likely: 0, conservative: 0 };
  const busy = samples.filter((n) => n > 0);
  if (!busy.length) return null;
  const rand = mulberry32(seed);
  const results = [];
  for (let i = 0; i < trials; i++) {
    let done = 0;
    let h = 0;
    while (done < remaining && h < maxHours) {
      done += samples[Math.floor(rand() * samples.length)];
      h++;
    }
    results.push(h);
  }
  results.sort((a, b) => a - b);
  const at = (p) => results[Math.min(results.length - 1, Math.ceil(p * results.length) - 1)];
  return { likely: at(0.5), conservative: at(0.85) };
}

/**
 * The project's roadmap: every milestone with its progress and a forecast, the current one (the
 * first not complete), and how many tasks sit outside any milestone. Forecasts add up: a later
 * milestone waits for the open work of the ones before it.
 */
export function roadmap(project, { state, history, mergedAt = [], now = new Date() }) {
  const milestones = milestoneProgress(project, state);
  const records = history ?? mergedAt.map((mergedAt, i) => ({ ref: String(i), size: 'M', mergedAt }));
  const ahead = [];
  for (const m of milestones) {
    ahead.push(...m.tasks.filter((t) => t.state !== 'done'));
    const f = forecast({ tasks: m.complete ? [] : ahead, history: records, now });
    m.forecast = f.likely == null ? null : f;
  }
  const scoped = new Set(milestones.flatMap((m) => m.tasks.map((t) => t.ref)));
  const backlog = (project.tasks || []).filter((t) => !scoped.has(t.ref) && state(t) !== 'done').length;
  const current = milestones.find((m) => !m.complete) || null;
  return { milestones, current: current ? current.id : null, backlog };
}

/** One line for a milestone: "75% ready, likely in about 8 hours. Adds 4K vehicle textures." */
export function milestoneLine(m) {
  if (!m) return null;
  const when = m.complete ? 'shipped' : m.forecast ? `likely ${m.forecast.likelyText}` : 'no pace yet';
  return `${m.percent}% ready, ${when}${m.benefit ? `. ${m.benefit}` : ''}`;
}
