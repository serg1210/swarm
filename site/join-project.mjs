import { resumeSelection } from './join-resume.mjs';
import { makeLauncher } from './join-launch.mjs';
import { homeRepo } from './target-command.mjs';

export async function contribute(saved, rows, authorized, launch) {
  const target = resumeSelection(saved, rows);
  if (!target) return { state: 'unavailable' };
  if (authorized !== true) return { state: 'setup' };
  return launch({ ...target, authorized });
}

// A pairing supplied by the local CLI, never a URL from the page: #pair is short-lived and covers
// one task, #device lasts while `swarm connect --runner` keeps running and covers any listed task.
export function pairedLauncher(fragment, request, accepted, gone = () => {}, busy = () => {}) {
  const match = /^#(?:pair|device)=(\d{4,5})\.([a-f0-9]{64})$/.exec(fragment);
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
    if (r.status === 423) busy(); // a connected computer runs one task at a time
    if (r.status !== 202) return false;
    const { login } = await r.json();
    if (typeof login !== 'string' || !login) return false;
    accepted(login);
    return true;
  });
}

const PAIR_KEY = 'serg1210/swarm/pair/v1';
const PAIR_MS = 600000; // the CLI's pairing lifetime; the link was printed before this page saw it
const DEVICE_MS = 8 * 3600000; // how long `swarm connect --runner` listens without a task
const isDevice = hash => hash.startsWith('#device=');
const paired = (hash, search, at) => isDevice(hash)
  ? { hash, until: at + DEVICE_MS, device: true, runner: new URLSearchParams(search).get('runner') }
  : { hash, until: at + PAIR_MS };

// A task pairing belongs to its task and runner. The open tab or filter does not matter, and
// a task without a project key belongs to the home repository.
const picked = search => {
  const q = new URLSearchParams(search), task = q.getAll('task').join(), key = q.getAll('projectKey').join();
  return JSON.stringify([task, key || (task && homeRepo + '#' + task.split('/')[0]), q.getAll('runner').join()]);
};
const samePick = (a, b) => picked(a) === picked(b);

// Keep an unused pairing for this tab only, so a reload of the same task link does not lose it.
// A device pairing follows the tab to any task.
export function pairFragment(store, hash, search, now) {
  if (typeof hash === 'string' && /^#(?:pair|device)=/.test(hash)) {
    try { store.setItem(PAIR_KEY, JSON.stringify({ hash, search, at: now })); } catch {}
    return paired(hash, search, now);
  }
  try {
    const saved = JSON.parse(store.getItem(PAIR_KEY));
    if (!saved) return null;
    const live = typeof saved.hash === 'string' && Number.isSafeInteger(saved.at) && saved.at <= now &&
      now < saved.at + (isDevice(saved.hash) ? DEVICE_MS : PAIR_MS);
    if (!live) store.removeItem(PAIR_KEY);
    else if (isDevice(saved.hash) || samePick(saved.search, search)) return paired(saved.hash, saved.search, saved.at);
  } catch {}
  return null;
}

export function forgetPair(store) {
  try { store.removeItem(PAIR_KEY); } catch {}
}

// The CLI found the paired task open when it printed the link, and its start checks the board
// again, so the paired task can be offered from the snapshot when GitHub reads are unavailable.
export const openPaired = (p, ref) => ({ ...p, tasks: p.tasks.map(t => t.ref === ref && t.state === 'u' ? { ...t, state: 'o' } : t) });
