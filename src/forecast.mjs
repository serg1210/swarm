// The browser and Node run the exact same code, including formatting and cold starts.
import { completions, forecast } from '../site/forecast.mjs';
export { forecast, inWords, SIZE_WEIGHT } from '../site/forecast.mjs';

/**
 * Replay each version once, just as it first becomes current. Timing comes from
 * the merged ledger. Use only records available at the cutoff for the estimate.
 */
export function backtest(project, { history = [], now = new Date() } = {}) {
  const records = completions(history, now);
  const finished = new Map(records.map((r) => [r.ref, r.time]));
  const byId = new Map(project.tasks.map((t) => [t.id, t]));
  const results = [];
  let cutoff = records[0]?.time;
  let skipped = 0, incomplete = 0;
  for (const milestone of project.milestones || []) {
    const tasks = milestone.tasks.map((id) => byId.get(id));
    if (!tasks.length || tasks.some((t) => !t || !finished.has(t.ref))) {
      incomplete++;
      cutoff = null;
      continue;
    }
    const actual = Math.max(...tasks.map((t) => finished.get(t.ref)));
    if (cutoff == null || actual <= cutoff) {
      skipped++;
      continue;
    }
    const estimate = forecast({
      now: cutoff,
      tasks: tasks.filter((t) => finished.get(t.ref) > cutoff).map((t) => ({ ref: t.ref, size: t.size, state: 'open' })),
      history: records.filter((r) => r.time <= cutoff),
    });
    const elapsed = (actual - cutoff) / 3_600_000;
    if (estimate.conservative == null) skipped++;
    else results.push({
      id: milestone.id, asOf: new Date(cutoff).toISOString(), elapsed, likely: estimate.likely,
      conservative: estimate.conservative, onTime: elapsed <= estimate.conservative,
    });
    cutoff = actual;
  }
  const hits = results.filter((r) => r.onTime).length;
  const total = results.length;
  const errors = results.map((r) => Math.abs(r.elapsed - r.likely)).sort((a, b) => a - b);
  return {
    project: project.id, total, hits, coverage: total ? hits / total : null,
    medianAbsoluteErrorHours: total ? (errors[Math.floor((total - 1) / 2)] + errors[Math.floor(total / 2)]) / 2 : null,
    skipped, incomplete, results,
  };
}

/** Minimal public history. Receipts are signed before review, so ts is a proxy for merge time. */
export function receiptHistory(project, receipts, now = new Date()) {
  const sizes = new Map(project.tasks.map((t) => [t.id, t.size]));
  const entries = receipts
    .filter((r) => r.valid && r.kind === 'receipt' && r.project === project.id && r.task)
    .map((r) => ({ ref: `${r.project}/${r.task}`, size: sizes.get(r.task) || 'M', mergedAt: r.ts }));
  return completions(entries, now).map(({ ref, size, mergedAt }) => ({ ref, size, mergedAt }));
}

/** Match the time window fetched by Pages, without treating a branch name as proof of delivery. */
export async function pullTimes(board) {
  const times = new Map();
  if (board.kind !== 'github') return times;
  const rows = await board.api('GET', `${board.repoPath}/pulls?state=all&sort=created&direction=desc&per_page=50`).catch(() => null);
  for (const pr of Array.isArray(rows) ? rows : []) {
    const ref = /^swarm\/([^/]+\/[^/]+)\/[0-9a-f]+$/.exec(pr?.head?.ref)?.[1];
    if (!ref) continue;
    const entry = times.get(ref) || {};
    if (pr.merged_at && (!entry.mergedAt || pr.merged_at < entry.mergedAt)) entry.mergedAt = pr.merged_at;
    if (!pr.merged_at && !pr.closed_at && !entry.openedAt) entry.openedAt = pr.created_at;
    times.set(ref, entry);
  }
  return times;
}
