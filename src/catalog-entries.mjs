export const home = 'serg1210/swarm';
export const slug = x => typeof x === 'string' && /^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?\/(?!\.{1,2}$)[a-z0-9_.][a-z0-9._-]{0,99}$/i.test(x);
export const validId = x => typeof x === 'string' && /^[a-z0-9][a-z0-9-]*$/.test(x);
export const validTask = x => typeof x === 'string' && x.split('/').length === 2 && x.split('/').every(validId);

// Share normalization and de-duplication between the CLI and Pages, keeping CLI metadata.
export function registryProjects(registry) {
  const seen = new Map();
  for (const row of Array.isArray(registry?.projects) ? registry.projects : []) {
    if (!slug(row?.repo) || !validId(row.project) || typeof row.name !== 'string' || !row.name.trim()) continue;
    if (row.repoId !== undefined && (!Number.isSafeInteger(row.repoId) || row.repoId < 1)) continue;
    const repo = row.repo.toLowerCase(), key = repo + '#' + row.project;
    if (!seen.has(key)) seen.set(key, { ...row, repo, name: row.name.trim() });
  }
  return [...seen.values()];
}

export function catalogEntries(registry) {
  return registryProjects(registry).map(({ repo, project, name, repoId }) => ({
    repo, project, name, key: repo + '#' + project, ...(repoId ? { repoId } : {}),
  }));
}

export function currentRepository(entry, meta) {
  return Number.isSafeInteger(meta?.id) && meta.id > 0 && meta.private === false &&
    meta.archived === false && meta.disabled === false && typeof meta.full_name === 'string' &&
    meta.full_name.toLowerCase() === entry.repo && (entry.repoId === undefined || meta.id === entry.repoId);
}
