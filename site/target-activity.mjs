import { homeRepo, validRepo, validRef } from './target-command.mjs';

export function activityFor(target, rows) {
  if (!validRepo(target?.repo) || !Array.isArray(rows)) return [];
  return rows.filter(row => {
    const repo = row?.repo === undefined ? homeRepo : row.repo;
    return validRepo(repo) && repo.toLowerCase() === target.repo.toLowerCase() &&
      validRef(row?.ref) && row.ref.split('/')[0] === target.project;
  });
}
