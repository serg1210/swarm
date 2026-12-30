import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { keepTail } from './util.mjs';
import { scrubHome } from './report.mjs';
import { blocker } from './run-result.mjs';

/** Parsed entries of a history.jsonl file. A missing file gives []; malformed lines are skipped. */
export function readHistory(file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return [];
  }
  const entries = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try {
      const entry = JSON.parse(line);
      if (entry && typeof entry === 'object' && !Array.isArray(entry)) entries.push(entry);
    } catch {
      // skip malformed line
    }
  }
  return entries;
}

const cents = (n) => Math.round(n * 100) / 100;

const workKey = (e) => JSON.stringify([e.repo, e.task]);

/**
 * Totals by status and by runner. Costs are rounded to cents. Held work that was submitted later
 * is in the history twice with the same usage, so only the submitted entry counts its cost. A run
 * whose agent never started (`setup`) is `blocked`, not failed; the count is there only above 0.
 */
export function summarizeHistory(entries) {
  const lastSubmitted = new Map();
  entries.forEach((e, i) => { if (e.status === 'submitted') lastSubmitted.set(workKey(e), i); });
  const total = { submitted: 0, failed: 0, costUsd: 0 };
  const byRunner = {};
  for (const [i, e] of entries.entries()) {
    const name = e.runner || 'unknown';
    const r = (byRunner[name] ||= { submitted: 0, failed: 0, costUsd: 0 });
    const usage = e.status === 'held' && lastSubmitted.get(workKey(e)) > i ? null : e.usage;
    const cost = Number(usage?.costUsd) || 0;
    if (e.status === 'submitted') {
      total.submitted++;
      r.submitted++;
    } else if (e.status === 'failed' && e.setup === true) {
      total.blocked = (total.blocked || 0) + 1;
      r.blocked = (r.blocked || 0) + 1;
    } else if (e.status === 'failed') {
      total.failed++;
      r.failed++;
    }
    total.costUsd += cost;
    r.costUsd += cost;
    if (usage?.costEstimated) r.costEstimated = true;
  }
  for (const r of Object.values(byRunner)) r.costUsd = cents(r.costUsd);
  return { ...total, costUsd: cents(total.costUsd), byRunner };
}

/**
 * What the runs of the last 24 hours produced, or what blocked them, in one line. `entries` are
 * oldest first; `fixes` maps a runner's name to its sign-in command. Reviews, dry runs and runs
 * that never asked an agent leave no entry, so an empty day is only "no run on record".
 */
export function dayLine(entries, { now = new Date(), fixes = {} } = {}) {
  const end = now.getTime();
  const day = entries.filter((e) => {
    const t = Date.parse(e.ts);
    return t > end - 24 * 3_600_000 && t <= end;
  });
  const last = day.at(-1);
  if (!last) return 'Today: no run on record.';
  const count = (matches) => day.filter(matches).length;
  const submitted = count((e) => e.status === 'submitted');
  const proposed = count((e) => e.status === 'proposed' || e.status === 'found');
  const failed = count((e) => e.status === 'failed' && e.setup !== true);
  const cost = `$${summarizeHistory(day).costUsd.toFixed(2)}`;
  if (submitted + proposed > 0) {
    const parts = [[submitted, 'submitted'], [proposed, 'proposed'], [failed, 'failed']].filter(([n]) => n > 0).map(([n, what]) => `${n} ${what}`);
    return `Today: ${[...parts, cost].join(', ')}`;
  }
  if (last.setup === true) {
    return `Today: nothing. ${blocker({ runner: last.runner, error: last.error, fix: fixes[last.runner] }).replace(' Nothing submitted.', '')}`;
  }
  return `Today: nothing submitted, ${failed} failed, ${cost}`;
}

/**
 * Why the latest run failed, when it did and said why, so that a failure on a scheduled run is
 * seen next time someone looks. `setup` means the agent never started on this machine.
 */
export function lastProblem(entries) {
  const last = entries.at(-1);
  if (!last || last.status !== 'failed' || !(last.error || last.transcript)) return null;
  const out = { ts: last.ts, task: last.task, error: last.error || null, setup: Boolean(last.setup) };
  // Only the path: the agent's output can echo repository text, which must not reach the host agent.
  if (last.transcript && fs.existsSync(last.transcript)) out.transcript = last.transcript;
  return out.error || out.transcript ? out : null;
}

const ESCAPES = /\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)?|.)/g;
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Terminal control characters stripped, and home directories replaced with `~`. */
export function cleanTail(text, home = os.homedir()) {
  let s = String(text || '').replace(ESCAPES, '').replace(/\r\n?/g, '\n').replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '');
  if (home && home.length > 1) s = s.replace(new RegExp(`${escapeRe(home)}(?![^\\\\/\\s\`'")])`, 'g'), '~');
  return scrubHome(s);
}

/**
 * Save the end of a failed run's agent output in `dir`, one file per run, keeping the newest
 * `keep`. It stays on this machine: never put it in a receipt, pull request or board comment.
 * Returns the file, or null when there was nothing to keep.
 */
export function saveTail(dir, { task, text, keep = 10, home } = {}) {
  const clean = cleanTail(keepTail(text), home).trim();
  if (!clean) return null;
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = path.join(dir, `${stamp}-${String(task || 'run').replace(/[^\w.-]+/g, '_')}.txt`);
  fs.writeFileSync(file, clean + '\n', { mode: 0o600 });
  // Names sort by time; the file just written is always kept, even beside a same-millisecond one.
  const older = fs.readdirSync(dir).filter((f) => f.endsWith('.txt') && f !== path.basename(file)).sort();
  for (const old of older.slice(0, Math.max(0, older.length - keep + 1))) fs.rmSync(path.join(dir, old), { force: true });
  return file;
}
