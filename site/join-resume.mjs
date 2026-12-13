import { targetCommand } from './target-command.mjs';

export function resumeSelection(saved, rows) {
  if (!targetCommand(saved) || !Array.isArray(rows)) return null;
  const { repo, ref, runner } = saved;
  const matching = rows.filter(r => r?.ref === ref && typeof r.repo === 'string' && r.repo.toLowerCase() === repo.toLowerCase());
  if (matching.length !== 1 || matching[0].state !== 'open') return null;
  return { repo: matching[0].repo, ref, runner };
}
