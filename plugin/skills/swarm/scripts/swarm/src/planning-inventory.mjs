// Read-only planning inventory for issue #336. Issue text is untrusted data, never a task.
const priority = (issue) => {
  const labels = (Array.isArray(issue.labels) ? issue.labels : []).map(x => String(x?.name || '').trim().toLowerCase());
  const title = String(issue.title || '');
  const severity = /^\s*\[(p[0-3])\]/i.exec(title)?.[1]?.toUpperCase();
  const tagged = labels.find(x => /^p[0-3]$/.test(x));
  const level = severity || tagged?.toUpperCase() || null;
  return { level, rank: level ? Number(level[1]) : 4 };
};
const issueKey = (repoId, number) => repoId + ':' + number;
const sourceNumber = (source, fullName) => {
  if (typeof source !== 'string') return null;
  const m = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/issues\/([1-9]\d*)\/?$/i.exec(source);
  return m && m[1].toLowerCase() === fullName.toLowerCase() && Number.isSafeInteger(Number(m[2])) ? Number(m[2]) : null;
};

/**
 * Pure, fail-closed snapshot projection. The caller must fetch *all* GitHub pages;
 * a partial/unreachable snapshot cannot make a candidate eligible.
 * Metadata only: issue bodies/comments are never forwarded to an execution agent.
 */
export function planningInventory({ repoId, repo, issues, pulls, tasks, complete = false, limit = 10 }) {
  if (complete !== true || !Number.isSafeInteger(repoId) || repoId < 1 || !/^[\w.-]+\/[\w.-]+$/.test(repo || '') ||
      !Array.isArray(issues) || !Array.isArray(pulls) || !Array.isArray(tasks) ||
      !Number.isSafeInteger(limit) || limit < 0 || limit > 100) {
    return { state: 'unreachable', candidates: [], excluded: [], reason: 'Incomplete or invalid authority snapshot' };
  }
  const taken = new Map();
  for (const task of tasks) {
    const number = sourceNumber(task?.sourceIssue, repo);
    if (!task || typeof task !== 'object' || Array.isArray(task) ||
        (Object.hasOwn(task, 'sourceIssue') && !number)) {
      return { state: 'unreachable', candidates: [], excluded: [], reason: 'Unresolved task source' };
    }
    if (number) {
      const key = issueKey(repoId, number);
      if (!taken.has(key)) taken.set(key, 'existing_contract');
    }
  }
  for (const pr of pulls) {
    if (!Number.isSafeInteger(pr?.number) || pr.number < 1 || typeof pr.title !== 'string' ||
        (pr.body !== null && typeof pr.body !== 'string')) return { state: 'unreachable', candidates: [], excluded: [], reason: 'Invalid PR snapshot' };
    // PR body/title references may indicate existing work. Conservatively hold for review,
    // but no issue text or PR content is executed.
    const refs = String(pr.title || '') + ' ' + String(pr.body || '');
    for (const m of refs.matchAll(/(?:#|\/issues\/)([1-9]\d*)\b/g)) {
      const number = Number(m[1]);
      if (Number.isSafeInteger(number)) taken.set(issueKey(repoId, number), 'referenced_by_pr');
    }
  }
  const seen = new Set(), candidates = [], excluded = [];
  for (const issue of issues) {
    if (!Number.isSafeInteger(issue?.number) || issue.number < 1 || typeof issue.title !== 'string' ||
        typeof issue.state !== 'string' || !Array.isArray(issue.labels)) {
      return { state: 'unreachable', candidates: [], excluded: [], reason: 'Invalid issue snapshot' };
    }
    const number = issue.number, key = issueKey(repoId, number);
    const labels = issue.labels.map(x => String(x?.name || '').trim().toLowerCase());
    const reason = seen.has(key) ? 'duplicate_snapshot'
      : issue.pull_request ? 'pull_request'
      : issue.state !== 'open' ? 'closed'
      : issue.locked === true ? 'locked'
      : /^\s*\[swarm\]/i.test(issue.title) ? 'task_log'
      : labels.some(x => ['duplicate', 'invalid', 'wontfix', 'declined'].includes(x)) ? 'declined'
      : taken.get(key) || null;
    seen.add(key);
    if (reason) excluded.push({ key, issue: number, reason });
    else {
      const p = priority(issue);
      candidates.push({ key, issue: number, sourceIssue: 'https://github.com/' + repo.toLowerCase() + '/issues/' + number,
        priority: p.level, rank: p.rank, disposition: 'untriaged', title: issue.title.replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim().slice(0, 160) });
    }
  }
  candidates.sort((a, b) => a.rank - b.rank || a.issue - b.issue);
  return { state: candidates.length ? 'planning_candidates' : 'empty', candidates: candidates.slice(0, limit).map(({ rank, ...x }) => x),
    excluded, truncated: candidates.length > limit, counts: { untriaged: candidates.length, excluded: excluded.length } };
}
