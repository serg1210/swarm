import { targetCommand, validRepo, validRef } from './target-command.mjs';

export function resumeSelection(saved, rows) {
  if (!targetCommand(saved) || !Array.isArray(rows)) return null;
  const { repo, ref, runner } = saved;
  const matching = rows.filter(r => r?.ref === ref && typeof r.repo === 'string' && r.repo.toLowerCase() === repo.toLowerCase());
  if (matching.length !== 1 || matching[0].state !== 'open') return null;
  return { repo: matching[0].repo, ref, runner };
}

const TASK_KEY = 'serg1210/swarm/chosen-task/v1';
const TASK_MS = 24 * 3600000;

// `swarm connect --runner` prints a link that names no task and opens in another tab. Remember the
// task on show before connecting, never the link itself, so that tab can return to it.
export function rememberTask(store, { repo, ref }, now) {
  try { store.setItem(TASK_KEY, JSON.stringify({ repo, ref, at: now })); } catch {}
}

export function rememberedTask(store, now) {
  try {
    const { repo, ref, at } = JSON.parse(store.getItem(TASK_KEY));
    if (validRepo(repo) && validRef(ref) && Number.isSafeInteger(at) && at <= now && now < at + TASK_MS) return { repo, ref };
  } catch {}
  return null;
}

export function forgetTask(store) {
  try { store.removeItem(TASK_KEY); } catch {}
}

const RUNS_KEY = 'serg1210/swarm/runs/v1';
const RUN_MS = 7 * 24 * 3600000;

// The last few tasks started from this browser, newest first, so a visitor can follow each to its merge.
export function savedRuns(store, now) {
  try {
    const rows = JSON.parse(store.getItem(RUNS_KEY));
    return (Array.isArray(rows) ? rows : []).filter(r => targetCommand(r) && typeof r.login === 'string' &&
      Number.isSafeInteger(r.sentAt) && r.sentAt <= now && now < r.sentAt + RUN_MS)
      .map(({ repo, ref, runner, login, sentAt }) => ({ repo, ref, runner, login, sentAt })).slice(0, 5);
  } catch { return []; }
}

export function rememberRun(store, { repo, ref, runner, login, sentAt }, now) {
  const earlier = savedRuns(store, now).filter(r => r.repo !== repo || r.ref !== ref);
  try { store.setItem(RUNS_KEY, JSON.stringify([{ repo, ref, runner, login, sentAt }, ...earlier].slice(0, 5))); } catch {}
}
