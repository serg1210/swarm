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

/** The version multiplier preserves the relative weights within a release. */
export function pickWeight(row, siblings = [], { focus } = {}) {
  const version = focus?.current.has(row.task.ref) ? 3 : focus?.next.has(row.task.ref) ? 1.5 : 1;
  return (1 + 2 * momentum(row, siblings)) * SIZE_WEIGHT[sizeRank(row)] * version;
}

/**
 * The task a run should take: a random draw weighted by pickWeight(), so moving features and small
 * tasks win most draws while volunteers running at the same time still spread over the open tasks
 * instead of racing for one claim. Rows have the shape openTasks() returns.
 */
export function pickTask(candidates, { siblings = [], random = Math.random, focus } = {}) {
  if (!candidates?.length) return null;
  const weights = candidates.map((row) => pickWeight(row, siblings, { focus }));
  let at = random() * weights.reduce((n, w) => n + w, 0);
  for (let i = 0; i < candidates.length; i++) {
    at -= weights[i];
    if (at < 0) return candidates[i];
  }
  return candidates[candidates.length - 1];
}
