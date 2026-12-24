// A task is in one state at a time, and only the host moves it (worker.mjs, merge.mjs,
// recover.mjs). An agent cannot, so it cannot skip a step: the one way from writing to submitted
// is a pass from the sandboxed verifier, and the one way to merged is through the merge rule.
// The worker loop and the connector session hold the state and go through next(); the moves after
// submitted happen on other machines and are read from the board.
export const NEXT = {
  open: { claim: 'write' },
  write: { pass: 'submitted', fail: 'fix', release: 'open' },
  fix: { pass: 'submitted', fail: 'fix', release: 'open' },
  submitted: { reject: 'open', merge: 'merged' },
  merged: { regress: 'open' },
};

/** The state after `event`. A move the table does not list is a bug in the host, so it throws. */
export function next(state, event) {
  const to = NEXT[state]?.[event];
  if (!to) throw new RangeError(`no move "${event}" from dispatch state "${state}"`);
  return to;
}

// What an agent is handed depends on the state. While a task is submitted, each reviewer is given
// it as `review`, or as `challenge` once another worker has approved the same change. Beyond the
// maintainers' own task file and rules, an agent is shown only the sections listed here, each cut
// to its limit in characters. Showing a state more means changing this table.
export const STATES = {
  // A first attempt: where other workers' attempts ended.
  write: { stuck: 600, rejection: 1500 },
  // A check failed on this worker's own change: that output, and what a reviewer turned down before.
  fix: { rejection: 1500, failure: 12_000 },
  // Another worker's change. Never its author's summary and never another reviewer's opinion.
  review: { diff: 60_000 },
  // The same, for the reviewer who comes after an approval: told that one exists, never what it said.
  challenge: { diff: 60_000 },
};

/** `sections` as { name: text }, keeping only what `state` may see. Longer text is cut and marked. */
export function payload(state, sections) {
  if (!Object.hasOwn(STATES, state)) throw new RangeError(`unknown dispatch state: ${state}`);
  const out = {};
  for (const [name, limit] of Object.entries(STATES[state])) {
    const text = String(sections[name] ?? '');
    if (!text) continue;
    // The end of a failure is where a test runner says what failed, so that section keeps both ends.
    out[name] = text.length <= limit ? text : name === 'failure' ? `${text.slice(0, limit / 2)}\n... (truncated)\n${text.slice(-limit / 2)}` : `${text.slice(0, limit)}\n... (truncated)`;
  }
  return out;
}
