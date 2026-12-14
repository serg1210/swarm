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
  interrupted: 'The run ended without a confirmed result.',
};

export function runResult(status, where) {
  const pullRequest = status === 'submitted' && /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/[1-9]\d*$/.test(where) ? where : null;
  const report = status === 'submitted' ? pullRequest || 'Submitted for review.' : messages[status] || messages.interrupted;
  return { status, report, pullRequest };
}
