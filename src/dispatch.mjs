// Each time Swarm hands work to an agent, the task is in one state:
//
//   open -> write -> fix (while a check fails) -> submitted -> review -> merged -> recover
//
// The host moves a task from one state to the next (worker.mjs, review.mjs, merge.mjs,
// recover.mjs). An agent cannot, so it cannot skip a step. Beyond the maintainers' own task file
// and rules, an agent is shown only the sections its state lists here, each cut to its limit in
// characters. Showing a state more means changing this table.
export const STATES = {
  // A first attempt: where other workers' attempts ended.
  write: { stuck: 600, rejection: 1500 },
  // A check failed on this worker's own change: that output, and what a reviewer turned down before.
  fix: { rejection: 1500, failure: 12_000 },
  // Another worker's change. Never its author's summary and never another reviewer's opinion.
  review: { diff: 60_000 },
};

/** `sections` as { name: text }, keeping only what `state` may see. Longer text is cut and marked. */
export function payload(state, sections) {
  if (!Object.hasOwn(STATES, state)) throw new RangeError(`unknown dispatch state: ${state}`);
  const out = {};
  for (const [name, limit] of Object.entries(STATES[state])) {
    const text = String(sections[name] ?? '');
    if (text) out[name] = text.length > limit ? `${text.slice(0, limit)}\n... (truncated)` : text;
  }
  return out;
}
