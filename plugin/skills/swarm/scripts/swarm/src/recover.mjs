// A merge is not the end of a task: the checks run again on the default branch, and when they
// fail there this decides what that means for the submission that was just merged. It answers
// two questions apart, because one can be right while the other is wrong: did the branch start
// failing at this commit, and did this merge cause it? A merge onto a branch that was already
// failing is not blamed.

/** Task refs whose receipts are among `files` (the files a commit added). */
export function receiptTasks(files) {
  const refs = new Set();
  for (const f of files) {
    const m = /^\.swarm\/receipts\/([a-z0-9][a-z0-9-]*)\/([a-z0-9][a-z0-9-]*)\/[^/]+\.json$/.exec(f);
    if (m) refs.add(`${m[1]}/${m[2]}`);
  }
  return [...refs].sort();
}

/**
 * `added`: files the commit `head` added over its first parent. `verifyAt(commit, tasks, own)` runs
 * the project checks of those tasks at a commit, with the tasks' own steps when `own`, and returns
 * { ok, failure }. Returns { verdict, tasks, failure? } where verdict is one of:
 *   not-a-submission  the commit merged no receipt, so there is no task to give back
 *   passing           the checks pass here (a failure elsewhere did not reproduce)
 *   already-failing   they fail, and failed before this merge too
 *   regressed         they fail, and passed before this merge
 */
export async function recheck({ added, head, parent, verifyAt }) {
  const tasks = receiptTasks(added);
  if (!tasks.length) return { verdict: 'not-a-submission', tasks };
  const now = await verifyAt(head, tasks, true);
  if (now.ok) return { verdict: 'passing', tasks };
  // A task's own test is expected to fail before its change, so only the project's checks say
  // whether the branch was sound then.
  const before = await verifyAt(parent, tasks, false);
  return { verdict: before.ok ? 'regressed' : 'already-failing', tasks, failure: now.failure };
}
