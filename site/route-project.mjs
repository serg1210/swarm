import { resolveTarget } from './target-links.mjs';
import { targetCommand } from './target-command.mjs';

export function routeProject(search, entries, runner) {
  const choice = resolveTarget(search, entries);
  if (!choice) return null;
  const entry = entries.find(e => e?.repo === choice.repo && e.project === choice.ref.split('/')[0]);
  if (entry.available !== true || !Array.isArray(entry.tasks)) return null;
  const matches = entry.tasks.filter(t => t?.ref === choice.ref);
  if (matches.length !== 1 || matches[0].state !== 'open') return null;
  const command = targetCommand({ ...choice, runner });
  return command ? { ...choice, command } : null;
}

// The listed project for this repository that still has open tasks, if any.
export const openProject = (projects, repo, id) => (projects || []).find(p =>
  p?.repo?.toLowerCase() === repo?.toLowerCase() && p.repoId === id && p.available === true &&
  Array.isArray(p.tasks) && p.tasks.some(t => t?.state === 'open'));
