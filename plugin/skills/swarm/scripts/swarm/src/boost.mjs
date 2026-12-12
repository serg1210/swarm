// A boost: a volunteer puts a fixed amount on a project, a feature or a task right now, on top of
// what leftover runs give. It skips the leftover rules because the volunteer chose to spend now,
// but it has a hard cap, stops at the provider's own limit, and says plainly what it spends.

/** The most one `swarm boost` may spend, whatever was asked. */
export const BOOST_MAX_USD = 50;

/**
 * Budget for the next agent run, or null when less than `minRunUsd` is left. What is left is
 * rounded to a tenth of a cent first, so floating-point noise (0.0999…) counts as 0.10, then down
 * to whole cents.
 */
export function nextRunBudget(totalUsd, spentUsd, { perRunCap = 3, minRunUsd = 0.25 } = {}) {
  const left = Math.floor(Math.round((totalUsd - spentUsd) * 1000) / 10) / 100;
  if (!(left >= minRunUsd)) return null;
  return Math.min(perRunCap, left);
}

const norm = (s) => String(s).trim().toLowerCase();

/**
 * The rows (as openTasks() returns them) a boost may work on. `milestone` is a set of task ids (or
 * refs) that make up one milestone. The input is not modified.
 */
export function boostTargets(rows, { task, feature, milestone } = {}) {
  return rows.filter((r) => {
    if (task && r.task.ref !== task && r.task.id !== task) return false;
    if (milestone && !milestone.has(r.task.id) && !milestone.has(r.task.ref)) return false;
    if (feature && (typeof r.task.feature !== 'string' || norm(r.task.feature) !== norm(feature))) return false;
    return true;
  });
}

/** The amount given with --usd, checked. */
export function parseBoostUsd(value) {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  if (!Number.isFinite(n) || n <= 0) throw new RangeError(`--usd needs an amount in dollars above zero, for example --usd 5${value === undefined ? '' : ` (got "${value}")`}.`);
  if (n > BOOST_MAX_USD) throw new RangeError(`A boost spends at most $${BOOST_MAX_USD} at a time; ask for $${BOOST_MAX_USD} or less.`);
  return n;
}
