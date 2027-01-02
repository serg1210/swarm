import { validRepo, validRef } from './target-command.mjs';

// A first run syncs the repository and checks quota before it claims.
export const CONFIRM_MS = 60000;

// A reservation appears in the live feed before the agent reports a step.
export function hasRunProgress(pending, rows, now) {
  const { repo, ref, login, sentAt, claimId } = pending || {};
  if (!validRepo(repo) || !validRef(ref) || typeof login !== 'string' || !login.trim() ||
      !Number.isSafeInteger(sentAt) || !Number.isSafeInteger(now) || !Array.isArray(rows)) return false;
  return rows.some(row => {
    if (!row || row.direct || !['writing', 'checking', 'reviewing'].includes(row.phase) ||
        row.ref !== ref || (claimId != null && row.claimId !== claimId) ||
        typeof row.repo !== 'string' || row.repo.toLowerCase() !== repo.toLowerCase() ||
        typeof row.who !== 'string' || row.who.toLowerCase() !== login.toLowerCase()) return false;
    // Date.parse also accepts local dates and normalizes impossible calendar days.
    if (typeof row.at !== 'string' || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(row.at)) return false;
    const at = Date.parse(row.at);
    return at >= sentAt && at <= now && now - at < 15 * 60000 &&
      new Date(row.at.slice(0, 10)).getUTCDate() === Number(row.at.slice(8, 10));
  });
}

function latestSignal(selection, events, now) {
  const { sentAt, repo, ref, login } = selection || {};
  if (!Number.isSafeInteger(sentAt) || !Number.isSafeInteger(now) || sentAt > now) return { state: 'unconfirmed' };
  const fallback = now - sentAt < CONFIRM_MS ? 'waiting' : 'unconfirmed';
  if (!validRepo(repo) || !validRef(ref) || typeof login !== 'string' || !login.trim() || !Array.isArray(events)) return { state: fallback };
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
  return last ? { state: states[last.kind], event: last } : { state: fallback };
}

export function joinState(selection, events, now) {
  return latestSignal(selection, events, now).state;
}

// The step is named in a public comment, so hidden characters are removed. The page escapes the text.
function stoppedText(value) {
  const step = typeof value === 'string' ? value.replace(/\p{C}+/gu, ' ').trim() : '';
  if (!step) return 'Task released. Check your terminal for the reason before retrying.';
  const reason = step === 'agent' ? 'your AI stopped without a finished change' : `it did not get past “${step}”`;
  return `Task released: ${reason}. Check your terminal for details before retrying.`;
}

// A 202 confirms delivery to the local launcher. Match the author's submission
// first, then use the exact PR number to follow merge events (which lack a login).
export function joinResult(selection, events, now, { active = false, syncedAt = 0 } = {}) {
  const { state, event } = latestSignal(selection, events, now);
  if (state !== 'submitted') {
    const status = {
      waiting: 'Delivered to your computer. Waiting for GitHub to confirm the task claim.',
      unconfirmed: syncedAt >= selection?.sentAt + CONFIRM_MS
        ? 'Start unconfirmed. Check your terminal for sign-in, quota or permission prompts before retrying.'
        : 'Waiting for fresh GitHub data. Check your terminal before retrying.',
      running: active ? 'Running. GitHub confirmed your claim. Follow the checks in your terminal.'
        : 'Claim recorded. Check your terminal for current progress.',
      stopped: stoppedText(event?.step),
    };
    return { state, text: status[state], ...(state === 'unconfirmed' && syncedAt >= selection?.sentAt + CONFIRM_MS && { retryable: true }) };
  }
  const { repo, ref, sentAt, login } = selection;
  const { pr } = event;
  if (!Number.isSafeInteger(pr) || pr < 1) return { state: 'unconfirmed', text: 'Check your terminal for the pull request link.' };
  const match = e => e?.pr === pr && e.ref === ref && typeof e.repo === 'string' &&
    e.repo.toLowerCase() === repo.toLowerCase() && Number.isSafeInteger(e.at) && e.at >= event.at && e.at <= now;
  const merge = events.find(e => match(e) && e.kind === 'merged');
  if (!merge) {
    if (events.some(e => match(e) && e.kind === 'closed')) return { state: 'closed', pr, text: 'Closed without merging. Read the feedback on your pull request.' };
    return { state, pr, text: 'Submitted for review. Follow the checks and feedback on your pull request.' };
  }
  // The board publishes valid signed receipts only. A task may have had other
  // attempts, so require this run's author, signer prefix and time window too.
  const r = merge.receipt;
  if (r?.task === ref && typeof r.handle === 'string' && r.handle.toLowerCase() === login.toLowerCase() &&
      typeof r.worker === 'string' && /^[a-f0-9]{16}$/.test(r.worker) && r.worker.slice(0, 8) === event.key &&
      Date.parse(r.ts) >= sentAt && Date.parse(r.ts) <= merge.at) {
    return { state: 'verified', pr, worker: r.worker, text: 'Verified and merged. Your signed receipt records this contribution.' };
  }
  return { state: 'merged', pr, text: 'Merged. A matching signed receipt is not yet visible.' };
}
