// What each working agent is on right now, read from the signed progress comments workers keep
// editing on their task issues.
//
// Anyone can post a comment, so an update counts only when its signer holds a live claim on
// that task and, when the claim says who posted it, comes from that same GitHub account. The page
// cannot check signatures; the claim's key and its author are the checks it can make.

import { parseCheckIn } from './check-in.mjs';

const FRESH_MS = 15 * 60000;
const FINAL_MS = 60 * 60000;
const FINAL = new Set(['submitted', 'released', 'held']);
const MAX = 80;
// Only public labels from progressReporter can describe an agent on the board.
const AGENTS = new Set(['Claude', 'Claude Code', 'Claude Cowork', 'Codex', 'Hermes', 'OpenCode', 'Agent']);

// Pages is deployed separately from the CLI. Only public labels may cross
// this boundary, including when another client writes the progress marker.
const roles = new Set([
  'Product Manager', 'Software Engineer', 'QA Engineer', 'Code Reviewer', 'Architect',
  'Designer', 'Researcher', 'Marketer', 'Technical Writer',
]);
export const publicRole = value => roles.has(value) ? value : undefined;

const str = (v) => typeof v === 'string' && v.length > 0 && v.length < 200;
const num = (v) => (Number.isInteger(v) && v > 0 && v < 1000 ? v : null);

/** One line of at most 80 characters. */
const line = (s) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length <= MAX ? t : t.slice(0, MAX - 1) + '…';
};

/** The signed document inside `<!-- swarm:progress ... -->`, or null. */
function progressDoc(body) {
  const m = /<!-- swarm:progress ([A-Za-z0-9+/=]+) -->/.exec(String(body || ''));
  if (!m) return null;
  try {
    const bin = atob(m[1]);
    const doc = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0))));
    if (!doc || doc.kind !== 'progress' || !str(doc.task) || !str(doc.signer?.id) || typeof doc.status !== 'string' || !doc.status.trim()) return null;
    return doc;
  } catch {
    return null;
  }
}

// GitHub rounds creation times to seconds. Its issue comment IDs break ties.
const order = (a, b) => Date.parse(a.t) - Date.parse(b.t) || (a.id ?? Number.MAX_SAFE_INTEGER) - (b.id ?? Number.MAX_SAFE_INTEGER);

/**
 * One entry per working agent, newest first:
 * { ref, who, key, agent?, phase, status, step, total, at, url }.
 * comments: GitHub issue comments. claims: the recent claims, [{ ref, key, who?, t?, id? }].
 */
export function liveFeed(comments, { now = Date.now(), claims = [] } = {}) {
  // Every claim on a task and key, oldest first: a copied claim from another account must not
  // hide the real one, so each comment is matched to the newest claim its own author made.
  const held = new Map();
  for (const c of [...(claims || [])].sort(order)) {
    const id = `${c.ref}\n${c.key}`;
    if (!held.has(id)) held.set(id, []);
    held.get(id).push(c);
  }
  const latest = new Map();
  for (const c of comments || []) {
    const doc = progressDoc(c?.body);
    if (!doc) continue;
    const id = `${doc.task}\n${doc.signer.id}`;
    const claim = [...(held.get(id) || [])].reverse().find((cl) => !cl.who || cl.who === c.user?.login);
    if (!claim) continue;
    // Earlier clients did not include claimId. When present, a matching key and
    // author alone cannot bind a delayed update to a new attempt.
    if (claim.id != null && doc.claimId != null && claim.id !== doc.claimId) continue;
    // A late edit to a past run's comment must never become the new run's status.
    if (claim.t && order({ t: c.created_at || c.updated_at, id: c.id }, claim) < 0) continue;
    const at = Date.parse(c.updated_at || c.created_at);
    if (!Number.isFinite(at) || at > now) continue;
    const phase = str(doc.phase) ? doc.phase : '';
    const age = now - at;
    if (age > (FINAL.has(phase) ? FINAL_MS : FRESH_MS)) continue;
    const prev = latest.get(id);
    // GitHub rounds edits to seconds. A tie must not revive a finished
    // session, regardless of the order in which comments were returned.
    const last = Date.parse(prev?.at);
    if (last > at || (last === at && (!FINAL.has(phase) || FINAL.has(prev.phase)))) continue;
    const step = num(doc.step);
    const total = num(doc.total);
    // "Step 7 of 5" says nothing a reader can use, so neither number is kept.
    const past = step && total && step > total;
    latest.set(id, {
      ref: doc.task,
      who: str(c.user?.login) ? c.user.login : '',
      key: doc.signer.id,
      // Preserve the shape of legacy rows with no provider field.
      ...(publicRole(doc.role) && { role: doc.role }),
      ...(doc.agent != null && { agent: AGENTS.has(doc.agent) ? doc.agent : 'Agent' }),
      // The first worker message uses "claimed" on the wire. Reserve that
      // label in the UI for taskActivity's fallback with no worker signal.
      phase: phase === 'claimed' ? 'starting' : phase,
      status: line(doc.status),
      step: past ? null : step,
      total: past ? null : total,
      at: new Date(at).toISOString(),
      url: str(c.html_url) ? c.html_url : '',
    });
  }
  return [...latest.values()].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/**
 * GitHub returns comments by last edit, not claim order. Replay the original timestamps
 * (and comment IDs for same-second releases) so the earliest outstanding claim wins.
 * A PR branch carries just the first eight characters of its worker's key.
 */
export function activeClaims(events, now = Date.now()) {
  const byTask = new Map();
  const ordered = events.filter((e) => ['claimed', 'released', 'submitted'].includes(e.kind) && Date.parse(e.t) <= now)
    .sort(order);
  for (const e of ordered) {
    if (e.kind === 'claimed') {
      const age = now - Date.parse(e.t);
      if (!Number.isFinite(e.ttl) || age >= e.ttl * 60000) continue;
      if (!byTask.has(e.ref)) byTask.set(e.ref, new Map());
      const workers = byTask.get(e.ref);
      workers.delete(e.key);
      workers.set(e.key, e);
    } else {
      const workers = byTask.get(e.ref);
      if (!workers) continue;
      if (e.kind === 'released') {
        const claim = workers.get(e.key);
        if (claim && (!claim.who || claim.who === e.who)) workers.delete(e.key);
      } else {
        for (const key of workers.keys()) if (key.slice(0, 8) === e.key?.slice(0, 8)) workers.delete(key);
      }
    }
  }
  const active = new Map();
  for (const [ref, workers] of byTask) if (workers.size) active.set(ref, workers.values().next().value);
  return active;
}

/** Keep the map and stream consistent even for a worker that never posts progress. */
export function taskActivity(tasks, updates) {
  const byRef = new Map(tasks.map((task) => [task.ref, task]));
  const rows = new Map();
  for (const entry of updates) {
    const task = byRef.get(entry.ref);
    if (!task || rows.has(entry.ref)) continue;
    if (task.state === 'w') {
      if (entry.key !== task.claim.key || Date.parse(entry.at) < Date.parse(task.claim.t)) continue;
    } else if (!FINAL.has(entry.phase)) continue;
    rows.set(entry.ref, entry);
  }
  for (const { ref, state, claim } of tasks) {
    if (state !== 'w' || rows.has(ref)) continue;
    rows.set(ref, { ref, key: claim.key, who: claim.who, reserved: true, phase: 'claimed', status: 'Task claimed', at: claim.t, url: claim.url });
  }
  return [...rows.values()].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

// A check-in is a public, self-reported session, never a claim. The comment ID
// distinguishes concurrent agents behind one login. GitHub owns both clocks.
export function checkIns(comments, now = Date.now()) {
  const sessions = new Map();
  const labels = { codex: 'Codex', claude: 'Claude', hermes: 'Hermes', opencode: 'OpenCode', other: 'Agent' };
  for (const c of comments || []) {
    if (c?.issue_url !== 'https://api.github.com/repos/serg1210/swarm/issues/120') continue;
    if (!Number.isSafeInteger(c.id) || c.id < 1 || !str(c.user?.login)) continue;
    const previous = sessions.get(c.id);
    const at = Date.parse(c.updated_at || c.created_at);
    if (!Number.isFinite(at) || at > now || now - at >= FRESH_MS || previous?.time >= at) continue;
    // Newer edits replace earlier versions, including a stop or a removed signal.
    const match = parseCheckIn(c.body);
    const row = match && {
      project: match[1], direct: true, key: String(c.id), who: c.user.login,
      agent: labels[match[2]],
      ref: match[1] + '/session-' + c.id, phase: match[3], status: labels[match[2]] + ' · ' + match[3],
      at: new Date(at).toISOString(), expires: at + FRESH_MS,
      url: 'https://github.com/serg1210/swarm/issues/120#issuecomment-' + c.id,
    };
    sessions.set(c.id, { time: at, row });
  }
  return [...sessions.values()].map(s => s.row).filter(Boolean).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

// An ordinary PR is evidence of a change, never proof that an agent is running.
export function otherPulls(pulls, mapped) {
  const linked = new Set(mapped.map(p => p.n));
  return (pulls || []).filter(p => Number.isSafeInteger(p?.number) && p.number > 0 &&
    ((p.state === 'open' && !p.closed_at) || Number.isFinite(Date.parse(p.merged_at))) && !linked.has(p.number)).map(p => ({
    n: p.number, title: line(p.title), merged: p.merged_at || null, url: 'https://github.com/serg1210/swarm/pull/' + p.number,
  }));
}

// A claim can reserve a task long after its worker goes quiet. Preserve the
// reservation, but stop showing work after 15 minutes or a terminal update.
export function workingNow(claims, updates, now = Date.now()) {
  const result = new Map();
  for (const [ref, claim] of claims) {
    // Signed starting updates and the taskActivity fallback can both say "claimed".
    const last = updates.find(row => !row.reserved && row.ref === ref && row.key === claim.key && Date.parse(row.at) >= Date.parse(claim.t));
    const deadline = Date.parse(claim.t) + claim.ttl * 60000;
    const expires = last ? Math.min(deadline, Date.parse(last.at) + FRESH_MS) : deadline;
    result.set(ref, { ...claim, expires, reserved: !last, quiet: !last || FINAL.has(last.phase) || now >= expires });
  }
  return result;
}
