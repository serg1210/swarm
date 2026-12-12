export const home = 'serg1210/swarm';
export const slug = x => typeof x === 'string' && /^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?\/(?!\.{1,2}$)[a-z0-9_.][a-z0-9._-]{0,99}$/i.test(x);
export const validId = x => typeof x === 'string' && /^[a-z0-9][a-z0-9-]*$/.test(x);
export const validTask = x => typeof x === 'string' && x.split('/').length === 2 && x.split('/').every(validId);

export function catalogEntries(registry) {
  const seen = new Map();
  for (const row of Array.isArray(registry?.projects) ? registry.projects : []) {
    if (!slug(row?.repo) || !validId(row.project) || typeof row.name !== 'string' || !row.name.trim()) continue;
    const repo = row.repo.toLowerCase(), project = row.project, key = repo + '#' + project;
    if (!seen.has(key)) seen.set(key, { repo, project, name: row.name.trim(), key });
  }
  return [...seen.values()];
}
