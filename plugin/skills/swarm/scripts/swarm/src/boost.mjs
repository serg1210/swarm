// A boost: a volunteer puts an amount they pick, or no limit at all, on a project, a feature or a
// task right now, on top of what leftover runs give. It skips the leftover rules because the
// volunteer chose to spend now, but it stops at the provider's own limit and says plainly what it
// spends.
import { forecast, SIZE_WEIGHT } from './forecast.mjs';

/** The most one `swarm boost --usd` may spend; beyond it, `--unlimited` says so explicitly. */
export const BOOST_MAX_USD = 500;

/** The least one agent run starts with, so the least `swarm boost --usd` may ask for. */
export const BOOST_MIN_USD = 0.25;

/**
 * Budget for the next agent run, or null when less than `minRunUsd` is left. Round down to
 * whole cents, allowing only for floating-point subtraction noise at a cent boundary.
 */
export function nextRunBudget(totalUsd, spentUsd, { perRunCap = 3, minRunUsd = BOOST_MIN_USD } = {}) {
  if (totalUsd === Infinity) return perRunCap;
  const left = Math.floor((totalUsd - spentUsd + Number.EPSILON * totalUsd) * 100) / 100;
  if (!(left >= minRunUsd)) return null;
  return Math.min(perRunCap, left);
}

/**
 * How one run shares `leftUsd` (from nextRunBudget, so at least BOOST_MIN_USD) among up to
 * `attempts` attempts: fewer attempts when each would get less than BOOST_MIN_USD, never none.
 */
export function splitRun(leftUsd, attempts, perRunCap) {
  const n = Math.max(1, Math.min(attempts, Math.floor(leftUsd / BOOST_MIN_USD)));
  return { attempts: n, budgetUsd: Math.min(perRunCap, Math.floor(Math.round(leftUsd * 100) / n) / 100) };
}

/**
 * How a wave shares what is left of a boost among up to `lanes` tasks running side by side: an
 * equal share each in whole cents, at most what one run may spend, and fewer lanes when a share
 * would be under BOOST_MIN_USD. The shares never add up to more than `leftUsd`, so a wave cannot
 * spend more than the boost. With no limit, every lane gets what one run may spend.
 */
export function waveShares(leftUsd, lanes, { attempts = 2, perRunCap = 3 } = {}) {
  const most = perRunCap * attempts;
  if (leftUsd === Infinity) return { lanes, usd: most };
  const cents = Math.floor(leftUsd * 100 + 1e-6);
  const n = Math.max(1, Math.min(lanes, Math.floor(cents / Math.round(BOOST_MIN_USD * 100))));
  return { lanes: n, usd: Math.min(most, Math.floor(cents / n) / 100) };
}

// Use the same measured costs as the ledger. Estimated token prices cannot fund a boost.
export function medianUnitCost(project, receipts, now = new Date()) {
  const sizes = new Map(project.tasks.map((t) => [t.id, t.size]));
  const costs = [];
  for (const r of receipts) {
    if (!r.valid || r.kind !== 'receipt' || r.project !== project.id || !(Date.parse(r.ts) <= +now)) continue;
    const size = sizes.get(r.task);
    const usd = r.usage?.costUsd;
    if (!Object.hasOwn(SIZE_WEIGHT, size) || r.usage?.costEstimated || !Number.isFinite(usd) || usd <= 0) continue;
    costs.push(usd / SIZE_WEIGHT[size]);
  }
  if (!costs.length) return null;
  costs.sort((a, b) => a - b);
  const mid = Math.floor(costs.length / 2);
  return costs.length % 2 ? costs[mid] : (costs[mid - 1] + costs[mid]) / 2;
}

/** Compare two forecasts at the same instant. Neither the task list nor the promise changes. */
export function boostEffect({ tasks = [], history = [], now = new Date(), usd, usdPerUnit }) {
  const beforeHours = forecast({ tasks, history, now }).likely;
  if (beforeHours === null) return { beforeHours, afterHours: null, savedHours: null };
  if (![usd, usdPerUnit].every((n) => Number.isFinite(n) && n > 0)) {
    return { beforeHours, afterHours: beforeHours, savedHours: 0 };
  }
  const open = tasks.map((task, index) => ({ task, index }))
    .filter(({ task }) => task.state === 'open' && Object.hasOwn(SIZE_WEIGHT, task.size))
    .sort((a, b) => SIZE_WEIGHT[a.task.size] - SIZE_WEIGHT[b.task.size]);
  const bought = new Set();
  let units = 0;
  for (const { task, index } of open) {
    units += SIZE_WEIGHT[task.size];
    if (units * usdPerUnit > usd + Number.EPSILON * usd) break;
    bought.add(index);
  }
  const remaining = tasks.filter((_, index) => !bought.has(index));
  const afterHours = forecast({ tasks: remaining, history, now }).likely;
  return { beforeHours, afterHours, savedHours: beforeHours - afterHours };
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
  if (/\.\d{3}/.test(String(value))) throw new RangeError('--usd must use dollars and cents (at most two decimal places).');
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
