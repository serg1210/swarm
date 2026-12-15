// Runs favour the current version, then the next. Small tasks and features already moving
// also get more weight. Momentum counts merged or claimed siblings of the same feature.

const SIZE_ORDER = { S: 0, M: 1, L: 2 };
const sizeRank = (row) => SIZE_ORDER[row.task?.size] ?? 3;

/** Merged or claimed siblings of the same feature (in the same project), not counting the row itself. */
export function momentum(row, siblings = []) {
  const feature = row?.task?.feature;
  if (typeof feature !== 'string' || !feature) return 0;
  const project = row.task.project;
  return siblings.filter((s) => s.task?.ref !== row.task.ref && s.task?.feature === feature && (project === undefined || s.task.project === project) && (s.state === 'done' || s.state === 'claimed')).length;
}

/** Size preference: small tasks finish features sooner, so they weigh more. */
const SIZE_WEIGHT = [3, 2, 1, 1];

// A volunteer says how capable their model is: `--tier` on a run, or once with `swarm init --tier`.
// A small model is offered small tasks only and a standard one nothing large. A frontier model
// leans to the large tasks instead, which leaves the small ones for everyone else. This routes
// work and grants nothing, so a wrong claim only costs the volunteer who made it.
const TIER_MAX = { small: 0, standard: 1, frontier: 3 };
const FRONTIER_WEIGHT = [1, 2, 3, 1];

/** The tier as given, or null for none. Throws on a name that is not a tier. */
export function checkTier(tier) {
  if (tier == null || tier === '') return null;
  if (!Object.hasOwn(TIER_MAX, tier)) throw new Error(`Unknown tier "${tier}". Use ${Object.keys(TIER_MAX).join(', ')}.`);
  return tier;
}

export const fitsTier = (row, tier) => !tier || sizeRank(row) <= TIER_MAX[tier];

/** The version multiplier preserves the relative weights within a release. */
export function pickWeight(row, siblings = [], { focus, tier } = {}) {
  const version = focus?.current.has(row.task.ref) ? 3 : focus?.next.has(row.task.ref) ? 1.5 : 1;
  return (1 + 2 * momentum(row, siblings)) * (tier === 'frontier' ? FRONTIER_WEIGHT : SIZE_WEIGHT)[sizeRank(row)] * version;
}

/**
 * The task a run should take: a random draw weighted by pickWeight(), so moving features and small
 * tasks win most draws while volunteers running at the same time still spread over the open tasks
 * instead of racing for one claim. Rows have the shape openTasks() returns. With a `tier`, only
 * tasks that tier is offered are drawn: null when none fits.
 */
export function pickTask(candidates, { siblings = [], random = Math.random, focus, tier } = {}) {
  candidates = (candidates || []).filter((row) => fitsTier(row, tier));
  if (!candidates.length) return null;
  const weights = candidates.map((row) => pickWeight(row, siblings, { focus, tier }));
  let at = random() * weights.reduce((n, w) => n + w, 0);
  for (let i = 0; i < candidates.length; i++) {
    at -= weights[i];
    if (at < 0) return candidates[i];
  }
  return candidates[candidates.length - 1];
}
