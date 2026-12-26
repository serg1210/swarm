// What a working agent is doing, as the one-line status Swarm prints, and when it is worth
// publishing. No side effects: the board writes it, the site reads it.
//
// Only these fixed sentences are ever published: never agent output, prompts, file names or diff
// content. The only values filled in are the runner's name, a verify step's name (both chosen by
// Swarm or the maintainer), the attempt number and the pull request number.

export const KINDS = ['claimed', 'writing', 'checking', 'verified', 'failed', 'submitted', 'released', 'held'];
/** Steps that end or decide something; they are published at once. */
export const FINAL = new Set(['verified', 'failed', 'submitted', 'released', 'held']);
const MAX = 80;

const word = (s, fallback) => String(s ?? '').replace(/\s+/g, ' ').trim() || fallback;
const line = (s) => {
  const t = String(s).replace(/\s+/g, ' ').trim();
  return t.length <= MAX ? t : t.slice(0, MAX - 1).replace(/[\uD800-\uDBFF]$/, '') + '…';
};

/** The one-line status for a step. Throws a RangeError for an unknown kind. */
export function progressStatus({ kind, runner, attempt, check, pr } = {}) {
  const agent = word(runner, 'agent');
  const n = Number.isInteger(attempt) && attempt > 0 ? attempt : 1;
  const step = word(check, '');
  const number = Number.isInteger(pr) && pr > 0 ? ` #${pr}` : '';
  switch (kind) {
    case 'claimed': return line(`Claimed, agent ${agent} starting`);
    case 'writing': return line(`Agent ${agent} writing, attempt ${n}`);
    case 'checking': return line(`Running check: ${step || 'checks'}`);
    case 'verified': return line('Verified');
    case 'failed': return line(step ? `Did not get past check: ${step}` : 'Attempt failed');
    case 'submitted': return line(`Pull request${number} opened`);
    case 'released': return line('Task given back');
    case 'held': return line('Verified, submitting on the next run');
    default: throw new RangeError(`unknown progress kind: ${kind}`);
  }
}

/**
 * Should the progress comment be edited now? `previous` is what was published last
 * (`{ kind, status, at }`) or null, `next` is `{ kind, status }`, `now` is in milliseconds.
 */
export function shouldPublish(previous, next, now, { minGapMs = 20000 } = {}) {
  if (!previous) return true;
  if (FINAL.has(next.kind)) return true;
  if (next.kind !== previous.kind) return true;
  if (next.status === previous.status) return false;
  return now - (previous.at ?? 0) >= minGapMs;
}
