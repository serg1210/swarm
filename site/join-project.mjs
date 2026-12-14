import { resumeSelection } from './join-resume.mjs';
import { makeLauncher } from './join-launch.mjs';

export async function contribute(saved, rows, authorized, launch) {
  const target = resumeSelection(saved, rows);
  if (!target) return { state: 'unavailable' };
  if (authorized !== true) return { state: 'setup' };
  return launch({ ...target, authorized });
}

// A short-lived, one-task pairing supplied by the local CLI, never a URL from the page.
export function pairedLauncher(fragment, request, accepted, gone = () => {}) {
  const match = /^#pair=(\d{4,5})\.([a-f0-9]{64})$/.exec(fragment);
  if (!match || Number(match[1]) > 65535 || Number(match[1]) < 1024) return null;
  return makeLauncher(async choice => {
    let r;
    try {
      r = await request('http://127.0.0.1:' + match[1] + '/start', {
      method: 'POST', redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + match[2] },
      body: JSON.stringify(choice), signal: AbortSignal.timeout(60000), // time to answer the browser's local network prompt
      });
    } catch (error) {
      // The local server stops listening once its link is used or expires, so a refused connection
      // (a TypeError) ends the pairing. A timeout means an unanswered prompt and keeps it for a retry.
      if (error?.name === 'TypeError') gone();
      throw error;
    }
    if (r.status === 410) gone(); // used or expired: a retry cannot succeed
    if (r.status !== 202) return false;
    const { login } = await r.json();
    if (typeof login !== 'string' || !login) return false;
    accepted(login);
    return true;
  });
}

const PAIR_KEY = 'serg1210/swarm/pair/v1';
const PAIR_MS = 600000; // the CLI's pairing lifetime; the link was printed before this page saw it

// Keep an unused pairing for this tab only, so a reload of the same task link does not lose it.
export function pairFragment(store, hash, search, now) {
  if (typeof hash === 'string' && hash.startsWith('#pair=')) {
    try { store.setItem(PAIR_KEY, JSON.stringify({ hash, search, at: now })); } catch {}
    return { hash, until: now + PAIR_MS };
  }
  try {
    const saved = JSON.parse(store.getItem(PAIR_KEY));
    if (!saved) return null;
    const live = typeof saved.hash === 'string' && Number.isSafeInteger(saved.at) && saved.at <= now && now < saved.at + PAIR_MS;
    if (!live) store.removeItem(PAIR_KEY);
    else if (saved.search === search) return { hash: saved.hash, until: saved.at + PAIR_MS };
  } catch {}
  return null;
}

export function forgetPair(store) {
  try { store.removeItem(PAIR_KEY); } catch {}
}

// The CLI found the paired task open when it printed the link, and its start checks the board
// again, so the paired task can be offered from the snapshot when GitHub reads are unavailable.
export const openPaired = (p, ref) => ({ ...p, tasks: p.tasks.map(t => t.ref === ref && t.state === 'u' ? { ...t, state: 'o' } : t) });
