import { validRepo, validRef } from './target-command.mjs';

// A first run syncs the repository and checks quota before it claims.
export const CONFIRM_MS = 60000;

export function joinState(selection, events, now) {
  const { sentAt, repo, ref, login } = selection || {};
  if (!Number.isSafeInteger(sentAt) || !Number.isSafeInteger(now) || sentAt > now) return 'unconfirmed';
  const fallback = now - sentAt < CONFIRM_MS ? 'waiting' : 'unconfirmed';
  if (!validRepo(repo) || !validRef(ref) || typeof login !== 'string' || !login.trim() || !Array.isArray(events)) return fallback;
  const states = { claimed: 'running', progress: 'running', released: 'stopped', submitted: 'submitted' };
  // GitHub times are whole seconds, so rank same-second events instead of trusting response order.
  const rank = { claimed: 0, progress: 0, released: 1, submitted: 2 };
  let last;
  for (const e of events) {
    if (!Number.isSafeInteger(e?.at) || e.at < sentAt || e.at > now || e.ref !== ref ||
        typeof e.repo !== 'string' || e.repo.toLowerCase() !== repo.toLowerCase() ||
        typeof e.login !== 'string' || e.login.toLowerCase() !== login.toLowerCase() ||
        !Object.hasOwn(states, e.kind)) continue;
    if (!last || e.at > last.at || (e.at === last.at && rank[e.kind] > rank[last.kind])) last = e;
  }
  return last ? states[last.kind] : fallback;
}
