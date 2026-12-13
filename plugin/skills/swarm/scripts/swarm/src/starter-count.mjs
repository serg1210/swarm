import { slug, validTask } from './catalog-entries.mjs';

export const eligible = t => slug(t?.repo) && validTask(t.ref) && t.state === 'open' &&
  t.size === 'S' && t.claimable === true && (!Object.hasOwn(t, 'published') || t.published === true) && t.available !== false && !t.unpublished && !t.claims?.length;

export function starterCount(rows, target = 20) {
  const unique = new Set(), repos = new Set();
  for (const t of Array.isArray(rows) ? rows : []) {
    if (!eligible(t)) continue;
    const repo = t.repo.toLowerCase();
    repos.add(repo);
    unique.add(repo + '#' + t.ref);
  }
  const count = unique.size;
  return { count, shortage: Math.max(0, (Number.isSafeInteger(target) && target >= 0 ? target : 20) - count), repositories: repos.size };
}
