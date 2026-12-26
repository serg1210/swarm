import { validateRepo } from './sponsor.mjs';
import { previewSponsor } from './sponsor-preview.mjs';

// Match the literal URL before normalization can hide a port or a dot segment.
export function repository(input) {
  const match = typeof input === 'string' && /^https:\/\/github\.com\/([^/]+\/[^/]+)\/?$/.exec(input);
  return validateRepo(match ? match[1] : input);
}

/** Discovery's eligible issues are suggestions only. Never export runnable tasks. */
export async function previewAdoption(input, { discover = previewSponsor } = {}) {
  const snapshot = await discover(repository(input), { dryRun: true });
  const { repo, repositoryId, base, permission, more, excluded, scanned, policy, project, issueAuthors } = snapshot;
  const candidates = project.tasks
    .filter(task => !/^\[swarm\]/i.test(task.title))
    .map(({ issue, title, url }) => ({ issue, title, url, author: issueAuthors?.[issue] ?? null, status: 'draft' }));
  return {
    repo, repositoryId, base, permission, more, excluded, scanned, policy,
    checks: project.verify, candidates, skippedLogs: project.tasks.length - candidates.length,
  };
}

const safeText = line => line.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, ' ');

export function renderAdoption(preview) {
  const { repo, base, permission, more, excluded, scanned, policy, checks, candidates, skippedLogs } = preview;
  const lines = [
    repo + ' @ ' + base + ' · read-only preview',
    'Access ' + (permission ?? 'unknown') + (permission === 'ADMIN' ? '' : ' · only an administrator can authorize setup'),
    policy.reason,
    'Policy files inspected · ' + (policy.evidence.map(file => file.path).join(', ') || 'none found'),
    'Proposed checks (not run) · ' + checks.map(check => check.run).join(', '),
    'Scanned ' + scanned + (scanned === 1 ? ' issue' : ' issues') + (more ? ' · partial scan, more pages available' : ''),
    'Excluded · ' + excluded.assigned + ' assigned · ' + excluded.linked + ' linked to a PR · ' +
      excluded.incomplete + ' incomplete · ' + excluded.other + ' other · ' + skippedLogs + (skippedLogs === 1 ? ' Swarm log' : ' Swarm logs'),
    '',
    'Draft candidates from up to 20 matches',
    ...candidates.map(c => '  ' + c.url + ' · ' + (c.author ? '@' + c.author : 'unknown author') + ' · ' + c.title),
  ];
  if (!candidates.length) {
    lines.push('  No candidates found. Label an unassigned issue with no open PR "good first issue" or "help wanted".');
  }
  lines.push('', 'Setup requires owner approval, editable paths, an offline test and a reviewer. No changes made.');
  return lines.map(safeText).join('\n');
}
