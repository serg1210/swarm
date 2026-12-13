// A boost: a volunteer puts an amount they pick, or no limit at all, on a project, a feature or a
// task right now, on top of what leftover runs give. It skips the leftover rules because the
// volunteer chose to spend now, but it stops at the provider's own limit and says plainly what it
// spends.

/** The most one `swarm boost --usd` may spend; beyond it, `--unlimited` says so explicitly. */
export const BOOST_MAX_USD = 500;

/** The least one agent run starts with, so the least `swarm boost --usd` may ask for. */
export const BOOST_MIN_USD = 0.25;

/**
 * Budget for the next agent run, or null when less than `minRunUsd` is left. What is left is
 * rounded to a tenth of a cent first, so floating-point noise (0.0999…) counts as 0.10, then down
 * to whole cents. With no limit (`totalUsd` Infinity) every run gets `perRunCap`.
 */
export function nextRunBudget(totalUsd, spentUsd, { perRunCap = 3, minRunUsd = BOOST_MIN_USD } = {}) {
  if (totalUsd === Infinity) return perRunCap;
  const left = Math.floor(Math.round((totalUsd - spentUsd) * 1000) / 10) / 100;
  if (!(left >= minRunUsd)) return null;
  return Math.min(perRunCap, left);
}

/**
 * How one run shares `leftUsd` (from nextRunBudget, so at least BOOST_MIN_USD) among up to
 * `attempts` attempts: fewer attempts when each would get less than BOOST_MIN_USD, never none.
 */
export function splitRun(leftUsd, attempts, perRunCap) {
  const n = Math.max(1, Math.min(attempts, Math.floor(leftUsd / BOOST_MIN_USD)));
  return { attempts: n, budgetUsd: Math.min(perRunCap, Math.floor((leftUsd / n) * 100) / 100) };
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

/**
 * The amount given with --usd, checked. Text must be plain decimal digits (`5`, `12.5`), so hex,
 * exponents, signs and padding are refused rather than read as some other amount.
 */
export function parseBoostUsd(value) {
  const n = typeof value === 'number' ? value : typeof value === 'string' && /^\d+(\.\d+)?$/.test(value) ? Number(value) : NaN;
  if (!Number.isFinite(n) || n <= 0) throw new RangeError(`--usd needs an amount in dollars above zero, for example --usd 5${value === undefined ? '' : ` (got "${value}")`}.`);
  if (n < BOOST_MIN_USD) throw new RangeError(`--usd needs at least $${BOOST_MIN_USD.toFixed(2)}, the least one run starts with (got "${value}").`);
  if (n > BOOST_MAX_USD) throw new RangeError(`A boost with an amount spends at most $${BOOST_MAX_USD} at a time; ask for $${BOOST_MAX_USD} or less, or use --unlimited to run until your plan stops it.`);
  return n;
}

/**
 * What a boost may spend: `{ unlimited: false, totalUsd }` for --usd, or
 * `{ unlimited: true, totalUsd: Infinity }` for --unlimited. Exactly one of the two must be given.
 */
export function parseBoostAmount({ usd, unlimited } = {}) {
  const noLimit = unlimited === true || unlimited === 'true';
  const hasUsd = usd !== undefined;
  if (noLimit && hasUsd) throw new RangeError('A boost takes either --usd <n> or --unlimited, not both.');
  if (noLimit) return { unlimited: true, totalUsd: Infinity };
  if (!hasUsd) throw new RangeError('A boost needs an amount: --usd <n> (for example --usd 20), or --unlimited to run until your plan stops it.');
  return { unlimited: false, totalUsd: parseBoostUsd(usd) };
}
