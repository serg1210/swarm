import { homeRepo, validRepo, validRef } from './target-command.mjs';

export function activityFor(target, rows) {
  if (!validRepo(target?.repo) || !Array.isArray(rows)) return [];
  return rows.filter(row => {
    const repo = row?.repo === undefined ? homeRepo : row.repo;
    return validRepo(repo) && repo.toLowerCase() === target.repo.toLowerCase() &&
      validRef(row?.ref) && row.ref.split('/')[0] === target.project;
  });
}

export function recentActivity(project, events, now) {
  if (!Number.isFinite(now)) return { opened: 0, merged: 0, latestMerge: null };
  // activityFor scopes PR numbers to one repository.
  const opened = new Set(), merged = new Set();
  let latestMerge = null, latestTime = -Infinity;
  for (const { kind, pr, t } of activityFor(project, events)) {
    if (!Number.isSafeInteger(pr) || pr <= 0 || typeof t !== 'string') continue;
    const time = Date.parse(t);
    if (!(time > now - 86400000 && time <= now)) continue;
    if (kind === 'submitted' || kind === 'opened') opened.add(pr);
    if (kind === 'merged') {
      merged.add(pr);
      if (time > latestTime || (time === latestTime && pr < latestMerge.pr)) {
        latestMerge = { pr, t };
        latestTime = time;
      }
    }
  }
  return { opened: opened.size, merged: merged.size, latestMerge };
}
