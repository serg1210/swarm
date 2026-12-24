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

export function runResult(status, where) {
  const pullRequest = (status === 'submitted' || status === 'proposed') && /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/[1-9]\d*$/.test(where) ? where : null;
  // proposed: a task drafted from an issue, waiting for a maintainer to merge it (issue-tasks.mjs).
  const report = status === 'submitted' ? pullRequest || 'Submitted for review.'
    : status === 'proposed' ? `Task drafted from an issue, waiting for a maintainer: ${pullRequest || 'pull request opened'}`
    // found: nothing to claim or draft, so the run tested the project and filed what it proved (issue-tasks.mjs).
    : status === 'found' ? `Defect proved with a failing test and filed: ${/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/[1-9]\d*$/.test(where) ? where : 'issue opened'}`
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
