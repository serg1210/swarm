// Planning a parallel run: which open tasks may be written side by side, one per lane.
//
// One worker holds a whole task, and agents never coordinate with each other, so the host decides
// what runs together. Two tasks that could change the same file never share a wave, a wave is at
// most MAX_LANES wide, and no wave starts while the project already has MAX_WAITING submissions
// in review: more open pull requests than anyone reads ship nothing sooner. Lanes only write.
// Reviewing and merging stay with the one run outside the lanes.
import fs from 'node:fs';
import path from 'node:path';
import { SWARM_ROOT, SWARM_LANE, LANE_NAME, matchesAny, readJson, ensureDir, alive, inTurn } from './util.mjs';

export const DEFAULT_LANES = 4;
// Lanes share one machine's checks and one account's writes to GitHub, so the width has a ceiling
// however many tasks are open. In the first fleet run on this repository, eleven workers on four
// processors submitted at the pace of the verification queue, about one change a minute.
export const MAX_LANES = 6;
// A version holds ten tasks at most (swarm lint), and so does the review queue a wave may add to.
export const MAX_WAITING = 10;

const GLOB = /[*?{]/;
const fixedPrefix = (glob) => glob.slice(0, glob.search(GLOB));

/** True when two path patterns could name the same file. It errs towards true: a false overlap only moves a task to a later wave. */
export function pathsOverlap(a, b) {
  const ga = GLOB.test(a);
  const gb = GLOB.test(b);
  if (!ga && !gb) return a === b;
  if (!ga) return matchesAny(a, [b]);
  if (!gb) return matchesAny(b, [a]);
  const pa = fixedPrefix(a);
  const pb = fixedPrefix(b);
  return pa.startsWith(pb) || pb.startsWith(pa);
}

/** A path both tasks may write, or null when they cannot touch the same file. A file is named in preference to a pattern. */
export function sharedPath(a, b) {
  for (const x of a.paths || []) {
    for (const y of b.paths || []) if (pathsOverlap(x, y)) return GLOB.test(x) && !GLOB.test(y) ? y : x;
  }
  return null;
}

/**
 * A file both tasks name outright, or null. Used against work already in flight: a broad pattern
 * such as src/** says where a task may write, not what it writes, and one such claim must not
 * stop every wave.
 */
export function sameFile(a, b) {
  const named = new Set((b.paths || []).filter((p) => !GLOB.test(p)));
  return (a.paths || []).find((p) => !GLOB.test(p) && named.has(p)) ?? null;
}

/** Lanes on this machine that still hold an unfinished session: [{ lane, task, session, repo }], by lane name. `repo` is as the session was given it. */
export function unfinishedLanes({ root = SWARM_ROOT, now = Date.now() } = {}) {
  const base = path.join(root, 'lanes');
  if (!fs.existsSync(base)) return [];
  const found = [];
  for (const lane of fs.readdirSync(base).filter((name) => LANE_NAME.test(name)).sort()) {
    const dir = path.join(base, lane, 'sessions');
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json'))) {
      let s = null;
      try { s = readJson(path.join(dir, file), null); } catch { /* a damaged session file holds no lane */ }
      if (s?.status === 'active' && Date.parse(s.expiresAt) > now && fs.existsSync(s.workDir)) {
        found.push({ lane, task: s.taskRef, session: s.id, repo: s.repoSpec });
        break;
      }
    }
  }
  return found;
}

// What each worker on this machine is on right now, one file per lane (or per process outside the
// lanes). A board cannot keep the rules of a wave: on GitHub a claim belongs to the worker's key,
// every lane signs with that one key, and so two lanes that claim one task both find themselves
// first. The rules are kept here instead, whoever planned the wave and whoever started the lane.
const HOLD_STALE_MS = 6 * 60 * 60_000; // no process works on one task for longer
const holdDir = (root) => path.join(root, 'lanes', '.held');
const holdFile = (root, lane, pid) => path.join(holdDir(root), lane ? `${lane}.json` : `run-${pid}.json`);
function sessionLive(root, lane, id, now) {
  let s = null;
  try { s = readJson(path.join(root, ...(lane ? ['lanes', lane] : []), 'sessions', `${id}.json`), null); } catch { /* a damaged session holds nothing */ }
  return s?.status === 'active' && Date.parse(s.expiresAt) > now && fs.existsSync(s.workDir);
}
const putHold = (root, hold) => {
  const file = holdFile(root, hold.lane, hold.pid);
  ensureDir(path.dirname(file));
  // Written whole or not at all: a reader never sees half of it.
  fs.writeFileSync(`${file}.${process.pid}.tmp`, JSON.stringify(hold));
  fs.renameSync(`${file}.${process.pid}.tmp`, file);
};

/**
 * The tasks held on this machine: [{ lane, repo, task, paths, pid, session, at }]. A hold lasts
 * as long as the process that took it, or the session it was handed to. One left behind is removed.
 */
export function laneHolds({ root = SWARM_ROOT, now = Date.now() } = {}) {
  const dir = holdDir(root);
  if (!fs.existsSync(dir)) return [];
  const live = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json'))) {
    const file = path.join(dir, f);
    let h = null;
    try { h = readJson(file, null); } catch { /* damaged: removed below */ }
    const held = h && typeof h.task === 'string' && (h.session ? sessionLive(root, h.lane, h.session, now) : alive(h.pid) && now - Date.parse(h.at) < HOLD_STALE_MS);
    if (held) live.push(h);
    else fs.rmSync(file, { force: true });
  }
  return live;
}

/**
 * Take `task` for this worker process, or say why not: { ok: true } or { ok: false, reason }.
 * One worker holds a task, a lane holds one task, and two lanes never hold tasks that could
 * change the same file. `repo` is the repository's slug, the same in every lane.
 */
export function holdTask({ repo, task, lane = SWARM_LANE, pid = process.pid }, { root = SWARM_ROOT } = {}) {
  return inTurn('hold', () => {
    const others = laneHolds({ root }).filter((h) => !(h.lane === lane && h.pid === pid && !h.session));
    const busy = lane && others.find((h) => h.lane === lane);
    if (busy) return { ok: false, reason: `lane ${lane} is already on ${busy.task}, and a lane holds one task` };
    for (const h of others.filter((x) => x.repo === repo)) {
      const who = h.lane ? `lane ${h.lane}` : 'the run outside the lanes';
      if (h.task === task.ref) return { ok: false, reason: `${who} is already on it` };
      const file = lane && h.lane ? sharedPath(task, h) : null;
      if (file) return { ok: false, reason: `it changes ${file}, like ${h.task} in ${who}` };
    }
    putHold(root, { lane: lane || null, repo, task: task.ref, paths: task.paths || [], pid, session: null, at: new Date().toISOString() });
    return { ok: true };
  }, { root, pollMs: 20 });
}

/** Hand this process's hold to the session that now owns the task: it lasts as long as the session. */
export function bindHold(session, { lane = SWARM_LANE, pid = process.pid, root = SWARM_ROOT } = {}) {
  const mine = laneHolds({ root }).find((h) => h.lane === (lane || null) && h.pid === pid && !h.session);
  if (mine) putHold(root, { ...mine, session });
}

/** Let go of this process's hold. One handed to a session stays with the session. */
export function dropHold({ lane = SWARM_LANE, pid = process.pid, root = SWARM_ROOT } = {}) {
  const file = holdFile(root, lane, pid);
  let h = null;
  try { h = readJson(file, null); } catch { /* damaged: nothing to keep */ }
  if (!h || (h.pid === pid && !h.session)) fs.rmSync(file, { force: true });
}

/**
 * Up to `width` tasks, no two of which can change the same file, one per lane.
 *
 * candidates  open rows, in the shape openTasks() returns
 * draw        picks the next row from those left (the run's own weighted pick), so a wave favours
 *             the tasks single runs would take
 * inFlight    rows already claimed or in review, by anyone: a new task waits for one it names a file with
 * waiting     submissions in review in the project
 * room        (row) => how many more claims this worker may hold in the row's project
 * resuming    lanes that still hold a session, from unfinishedLanes(): they keep their lane and count
 *
 * Returns { lanes: [{ lane, task, title, size, paths } | { lane, task, session, resume: true }],
 *           later: [{ task, title, reason }], width, waiting, reason }. `reason` says why no new
 * task starts, and is null when one does.
 */
export function planLanes(candidates, { width, draw = (rows) => rows[0], inFlight = [], waiting = 0, room = () => Infinity, resuming = [] } = {}) {
  const requested = Math.floor(Number(width));
  const asked = Math.min(MAX_LANES, Number.isFinite(requested) && requested >= 1 ? requested : DEFAULT_LANES);
  // A lane that resumes is already in flight: it keeps its place and will add to the queue too.
  const lanes = resuming.map((r) => ({ lane: r.lane, task: r.task, session: r.session, resume: true }));
  const queue = Math.max(0, MAX_WAITING - waiting - lanes.length);
  const limit = Math.max(0, Math.min(asked - lanes.length, queue));
  const taken = new Set(lanes.map((l) => l.lane));
  const names = Array.from({ length: MAX_LANES }, (_, i) => `w${i + 1}`).filter((name) => !taken.has(name));
  const chosen = [];
  const later = [];
  const used = new Map(); // project id -> claims this plan adds
  // A busy lane's task in this repository is not offered again, and nothing that could change one
  // of its files starts beside it. One in another repository only keeps its lane's name.
  const here = new Set(resuming.filter((r) => !r.elsewhere).map((r) => r.task));
  const mine = inFlight.filter((row) => here.has(row.task.ref));
  const pool = candidates.filter((row) => !here.has(row.task.ref));
  while (pool.length) {
    const row = draw(pool) || pool[0];
    pool.splice(pool.indexOf(row), 1);
    const put = (reason) => later.push({ task: row.task.ref, title: row.task.title, reason });
    const beside = [...mine, ...chosen].map((other) => ({ other, file: sharedPath(row.task, other.task) })).find((x) => x.file);
    const ahead = beside ? null : inFlight.filter((other) => other.task.ref !== row.task.ref && !mine.includes(other)).map((other) => ({ other, file: sameFile(row.task, other.task) })).find((x) => x.file);
    if (beside) put(`changes ${beside.file}, like ${beside.other.task.ref} in this wave`);
    else if (ahead) put(`changes ${ahead.file}, like ${ahead.other.task.ref}, which is not merged yet`);
    else if ((used.get(row.project.id) || 0) >= room(row)) put(`the project limits how many tasks one worker holds at once`);
    else if (chosen.length >= limit || !names.length) put(queue === 0 ? 'the review queue is full' : 'next wave');
    else {
      chosen.push(row);
      used.set(row.project.id, (used.get(row.project.id) || 0) + 1);
      lanes.push({ lane: names.shift(), task: row.task.ref, title: row.task.title, size: row.task.size, paths: row.task.paths });
    }
  }
  let reason = null;
  if (!chosen.length) {
    if (queue === 0) reason = `${waiting} submission${waiting === 1 ? '' : 's'} already wait${waiting === 1 ? 's' : ''} for review in this project. Starting more would not ship anything sooner: review and merge first.`;
    else if (!candidates.length) reason = 'No open tasks right now.';
    else if (later.length && later.every((l) => l.reason.startsWith('the project limits'))) reason = 'This worker already holds as many tasks as the project allows at once.';
    else reason = 'No open task can start beside the work already in flight.';
  }
  return { lanes, later, width: lanes.length, waiting, reason };
}
