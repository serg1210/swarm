import { home } from './catalog-entries.mjs';

export function catalogSnapshot(entries, summaries) {
  return entries.map(entry => {
    const row = summaries.find(s => s?.id === entry.project &&
      (s.repo === undefined ? home : typeof s.repo === 'string' && s.repo.toLowerCase()) === entry.repo &&
      s.available !== false && Array.isArray(s.tasks));
    return { ...row, ...entry, id: entry.project, available: !!row, tasks: row?.tasks || [] };
  });
}
