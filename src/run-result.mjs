// Only the worker's return value can confirm a submission. Logs may include output
// from checks, other people's reviews, or work held over from a previous run.
const messages = {
  held: 'Verified locally. Swarm will retry submission on the next run.',
  failed: 'The task did not pass verification. Nothing submitted.',
  setup: 'The agent could not start. Nothing submitted.',
  'dry-run': 'Dry run complete. Nothing submitted.',
  'lost-claim': 'Another worker took the task. Nothing submitted.',
  quota: 'Quota reserved. No task started.',
  blocked: 'Swarm could not submit from this device. No task started.',
  empty: 'No matching task is available.',
  regression: 'A merged change broke the checks on the default branch. No task started.',
  undrafted: 'No open task, and no task could be drafted from an issue. Nothing submitted.',
  interrupted: 'The run ended without a confirmed result.',
};

/**
 * The first line of a CLI's own error as plain words, at most 160 characters. It is shown to the
 * user and read by the host agent as it stands, so colour codes, links, addresses, file paths
 * (they name the user's home) and markup go.
 */
export function plainLine(error) {
  const line = String(error ?? '').replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').split('\n').find((l) => l.trim()) || '';
  const words = line.replace(/\S*[/\\]\S*|\bwww\.\S+|\b[\w-]+(\.[a-z]{2,})+\b\S*/gi, ' ').replace(/[^A-Za-z0-9 .,;()'-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return (words.length > 160 ? words.slice(0, 161).replace(/\s+\S*$/, '').slice(0, 160) : words).replace(/[.;, ]+$/, '');
}

/**
 * Why the agent could not start, as one sentence for the run's report. A sign-in problem names the
 * CLI and the command that fixes it; anything else is the CLI's own first line (plainLine).
 */
export function blocker({ runner, error, fix } = {}) {
  const plain = plainLine(error);
  if (!plain) return messages.setup;
  const who = /^[a-z]{1,20}$/.test(runner ?? '') ? runner : 'the agent CLI';
  // shortcut: a sign-in problem is recognised by the phrases CLIs use for it; add one when a CLI says it another way.
  // A refused API key is not one: signing in does not fix it.
  if (/\b(not (logged|signed) in|(logged|signed) out|please (log|sign) ?in|failed to authenticate|(login|session) (has )?expired)\b/i.test(plain) && !/\bapi[- ]?key\b/i.test(plain)) {
    // The command comes last and bare, so it can be copied as it stands.
    return `The agent could not start: ${who} is signed out. Nothing submitted.${/^[a-z]+( [a-z]+){0,3}$/.test(fix ?? '') ? ` Fix: ${fix}` : ''}`;
  }
  return `The agent could not start: ${plain}. Nothing submitted.`;
}

/** `why` ({ runner, error, fix }) says what stopped a run whose agent never started. */
export function runResult(status, where, why) {
  const pullRequest = (status === 'submitted' || status === 'proposed') && /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/[1-9]\d*$/.test(where) ? where : null;
  // proposed: a task drafted from an issue, waiting for a maintainer to merge it (issue-tasks.mjs).
  const report = status === 'submitted' ? pullRequest || 'Submitted for review.'
    : status === 'proposed' ? `Task drafted from an issue, waiting for a maintainer: ${pullRequest || 'pull request opened'}`
    // found: nothing to claim or draft, so the run tested the project and filed what it proved (issue-tasks.mjs).
    : status === 'found' ? `Defect proved with a failing test and filed: ${/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/[1-9]\d*$/.test(where) ? where : 'issue opened'}`
    : status === 'setup' && why ? blocker(why)
    : messages[status] || messages.interrupted;
  return { status, report, pullRequest };
}

// Attempts use a task slot even when the work is a proposal or a local preview.
// Losing a claim starts no agent and leaves that slot available.
export function sessionCounts() {
  return { used: 0, submitted: 0, proposed: 0, previews: 0, held: 0, failed: 0 };
}

export function countOutcome(total, status) {
  if (status === 'dry-run') total.previews++;
  else if (status === 'submitted' || status === 'proposed' || status === 'held') total[status]++;
  else if (status === 'found') total.proposed++; // an issue for a maintainer, like a drafted task
  else if (status === 'failed' || status === 'undrafted' || status === 'setup') total.failed++;
  else return;
  total.used++;
}
