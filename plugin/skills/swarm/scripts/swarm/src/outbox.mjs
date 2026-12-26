// Verified work that could not be submitted yet.
//
// Submitting needs GitHub, and GitHub can be out of reach for a moment after the work is done:
// the network drops, a login lapses, the service is down. The change is already verified and
// signed by then, so it is kept here with its work directory and submitted at the start of the
// next run, before anything new is started. The volunteer is never asked to push it by hand.
import fs from 'node:fs';
import path from 'node:path';
import { SWARM_HOME, SWARM_ROOT, SWARM_LANE, LANE_NAME, ensureDir, readJson, writeJson, ok, warn, removeTree } from './util.mjs';
import { findTask, completedTasks } from './project.mjs';
import { openRepo } from './open.mjs';
import { record } from './worker.mjs';
import { ClaimLostError } from './board/claim-error.mjs';
import { git } from './verify.mjs';

const MAX_AGE_MS = 7 * 24 * 3_600_000;
const dir = () => path.join(SWARM_HOME, 'outbox');
// Work a lane had to keep waits in that lane's own folder, and a lane may never run again. So the
// run outside the lanes sees and submits what every lane kept; a lane only counts its own.
function boxes() {
  const lanes = path.join(SWARM_ROOT, 'lanes');
  if (SWARM_LANE || !fs.existsSync(lanes)) return [dir()];
  return [dir(), ...fs.readdirSync(lanes).filter((lane) => LANE_NAME.test(lane)).map((lane) => path.join(lanes, lane, 'outbox'))];
}
const kept = new WeakMap(); // entry -> the file it was read from
const fileOf = (entry) => kept.get(entry) || path.join(dir(), `${entry.id}.json`);
const firstLine = (err) => String(err?.message || err).trim().split('\n')[0].slice(0, 200);

/** Keep a verified, signed change for a later submit. Returns the stored entry. */
export function hold({ repoSpec, taskRef, workDir, branch, claim, receipt, summary, approvalsNeeded, runner, usage, error }) {
  const entry = {
    id: `${taskRef.replace('/', '-')}-${Date.now().toString(36)}`,
    repoSpec,
    taskRef,
    workDir,
    branch,
    claim,
    receipt,
    summary,
    approvalsNeeded,
    runner,
    usage,
    heldAt: new Date().toISOString(),
    tries: 0,
    ...(error?.code === 'SWARM_DIRECT_OVERLAP' && { reconcile: true }),
    lastError: firstLine(error),
  };
  ensureDir(dir());
  writeJson(fileOf(entry), entry);
  return entry;
}

// A run stopped while writing an entry leaves a cut-off file. Skip it and leave it on disk, so one
// damaged file does not hide the rest.
function readEntry(file) {
  try {
    return readJson(file, null);
  } catch {
    return null;
  }
}

/** Every readable entry that is waiting to be submitted. */
export function held() {
  const entries = [];
  for (const box of boxes()) {
    if (!fs.existsSync(box)) continue;
    for (const f of fs.readdirSync(box).filter((f) => f.endsWith('.json'))) {
      const entry = readEntry(path.join(box, f));
      if (!entry) continue;
      kept.set(entry, path.join(box, f));
      entries.push(entry);
    }
  }
  return entries;
}

function drop(entry, { removeWork = true } = {}) {
  fs.rmSync(fileOf(entry), { force: true });
  if (removeWork && entry.workDir) removeTree(entry.workDir);
}

/**
 * Try to submit everything that is waiting. Never throws: a failure leaves the entry for the
 * next run. Work is dropped when it can no longer be used: its task is finished or gone, enough
 * other workers submitted in the meantime, its directory is missing, or it is a week old.
 * Returns { submitted: [{ task, where }], waiting, dropped }.
 */
export async function flushOutbox({ identity, now = Date.now() } = {}) {
  const out = { submitted: [], waiting: 0, dropped: 0 };
  // One process at a time submits kept work: the run outside the lanes. Two lanes starting
  // together would otherwise both send the same change.
  if (SWARM_LANE) return { ...out, waiting: held().length };
  for (const entry of held()) {
    try {
      // An overlapping PR disappearing is not authorization to replay a claim.
      // Keep this work for inspection, even beyond the transient retry window.
      if (entry.reconcile) {
        warn('Reconciliation required for ' + entry.taskRef + '. Automatic submission disabled.');
        out.waiting++;
        continue;
      }
      if (!fs.existsSync(entry.workDir) || now - new Date(entry.heldAt).getTime() > MAX_AGE_MS) {
        drop(entry);
        out.dropped++;
        continue;
      }
      const { repo, mirror, board } = await openRepo(entry.repoSpec, identity);
      const found = findTask(mirror.projects, entry.taskRef);
      const finished = found && completedTasks(mirror.dir, found.project.id).has(found.task.id);
      const others = found ? ((await board.claims(mirror.projects)).get(entry.taskRef) || []).filter((c) => c.submitted) : [];
      let mine;
      if (board.kind === 'git') {
        const head = (await git(entry.workDir, ['rev-parse', `${entry.branch}^{commit}`])).trim();
        mine = (await board.submissions()).find(s => s.taskRef === entry.taskRef && s.id === entry.branch && s.mine && s.head === head);
      } else {
        mine = others.find((c) => String(identity.id).startsWith(String(c.worker).slice(0, 8)));
      }
      if (mine) {
        // The push went through last time and only the answer was lost.
        record({ repo: repo.slug, task: entry.taskRef, status: 'submitted', usage: entry.usage, runner: entry.runner });
        drop(entry);
        out.submitted.push({ task: entry.taskRef, where: mine.number ? `#${mine.number}` : entry.branch });
        continue;
      }
      if (!found || finished || others.length >= found.project.replication) {
        drop(entry);
        out.dropped++;
        continue;
      }
      const access = await board.access({ prepare: true });
      if (!access.ok) throw new Error(access.reason);
      const sub = await board.submit({ workDir: entry.workDir, branch: entry.branch, claim: entry.claim, project: found.project, task: found.task, receipt: entry.receipt, summary: entry.summary, approvalsNeeded: entry.approvalsNeeded });
      record({ repo: repo.slug, task: entry.taskRef, status: 'submitted', usage: entry.usage, runner: entry.runner, where: sub.where });
      ok(`Submitted earlier work ${entry.taskRef} → ${sub.where}`);
      drop(entry);
      out.submitted.push({ task: entry.taskRef, where: sub.where });
    } catch (err) {
      if (err instanceof ClaimLostError) {
        drop(entry);
        out.dropped++;
        warn(`Earlier work on ${entry.taskRef} lost its claim and was not submitted.`);
        continue;
      }
      if (err?.code === 'SWARM_DIRECT_OVERLAP') entry.reconcile = true;
      writeJson(fileOf(entry), { ...entry, tries: (entry.tries || 0) + 1, lastError: firstLine(err) });
      warn(`Earlier work on ${entry.taskRef} is still waiting to be submitted: ${firstLine(err)}`);
      out.waiting++;
    }
  }
  return out;
}
