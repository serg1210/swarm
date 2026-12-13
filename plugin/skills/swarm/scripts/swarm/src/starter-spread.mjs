import { slug, validTask } from './catalog-entries.mjs';

export function spreadStarters(rows, limit) {
  if (!Number.isSafeInteger(limit) || limit <= 0 || !Array.isArray(rows)) return [];
  const groups = new Map(), seen = new Set(), picks = [];
  for (const t of rows) {
    if (!slug(t?.repo) || !validTask(t.ref)) continue;
    const key = t.repo.toLowerCase() + '#' + t.ref;
    if (seen.has(key)) continue;
    seen.add(key);
    const group = key.slice(0, key.lastIndexOf('/'));
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(t);
  }
  for (let i = 0; picks.length < Math.min(limit, seen.size); i++) {
    for (const list of groups.values()) {
      if (list[i]) picks.push(list[i]);
      if (picks.length === limit) break;
    }
  }
  return picks;
}
