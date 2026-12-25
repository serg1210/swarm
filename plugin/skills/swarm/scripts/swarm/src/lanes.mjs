// Planning a parallel run: which open tasks may be written side by side, one per lane.
//
// One worker holds a whole task, and agents never coordinate with each other, so the host decides
// what runs together. Two tasks that could change the same file never share a wave, a wave is at
// most MAX_LANES wide, and no wave starts while the project already has MAX_WAITING submissions
// in review: more open pull requests than anyone reads ship nothing sooner. Lanes only write.
// Reviewing and merging stay with the one run outside the lanes.
import fs from 'node:fs';
import path from 'node:path';
import { SWARM_ROOT, LANE_NAME, matchesAny, readJson } from './util.mjs';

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

/** Lanes on this machine that still hold an unfinished session: [{ lane, task, session }], by lane name. */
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
        found.push({ lane, task: s.taskRef, session: s.id });
        break;
      }
    }
  }
  return found;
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
  const pool = candidates.filter((row) => !lanes.some((l) => l.task === row.task.ref));
  while (pool.length) {
    const row = draw(pool) || pool[0];
    pool.splice(pool.indexOf(row), 1);
    const put = (reason) => later.push({ task: row.task.ref, title: row.task.title, reason });
    const beside = chosen.map((other) => ({ other, file: sharedPath(row.task, other.task) })).find((x) => x.file);
    const ahead = beside ? null : inFlight.filter((other) => other.task.ref !== row.task.ref).map((other) => ({ other, file: sameFile(row.task, other.task) })).find((x) => x.file);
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
