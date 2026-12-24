// Machine-local circuit breaker for repeated assertion failures. Never publish
// tails, use these records as review votes, or penalize infrastructure errors.
import fs from 'node:fs';
import path from 'node:path';
import { SWARM_HOME, ensureDir, sha256 } from './util.mjs';

// Projects are trusted snapshots returned by syncMirror. A task file cannot
// select its own revision. Offline catalog readers do not consult local history.
const bases = new WeakMap();
export function bindBase(projects, base) {
  for (const project of projects) bases.set(project, base);
  return projects;
}
function directory(mirror, task) {
  return path.join(SWARM_HOME, 'retry-budget', sha256(JSON.stringify([mirror.dir, mirror.base, task.ref])));
}
export function parked(project, task, dir) {
  const base = bases.get(project);
  return !!base && fs.existsSync(path.join(directory({dir, base}, task), 'parked'));
}
export function assertionKey(step) {
  if (step?.exit !== 1 || typeof step.failures !== 'string') return null;
  const blocks = step.failures.split(/\n(?=\s*not ok \d+ )/);
  // tapFailures caps each diagnostic at 30 lines. A shared prefix is inconclusive.
  if (blocks.some(block => block.split("\n").length >= 30)) return null;
  if (blocks.length >= 10 || !blocks.every(block => /^\s*not ok \d+ /.test(block) &&
      /^\s+code: ['"]?ERR_ASSERTION['"]?\s*$/m.test(block))) return null;
  return sha256(JSON.stringify([step.name, step.run, step.failures]));
}
export function noteFailure(mirror, task, step, session, attempt) {
  try {
    return persist(mirror, task, step, session, attempt);
  } catch {
    // Local storage failure must not strand a live claim. The ordinary
    // per-run limit still applies even without the cross-run budget.
    return false;
  }
}
function persist(mirror, task, step, session, attempt) {
  const key = assertionKey(step);
  if (!key) return false;
  const root = directory(mirror, task);
  const dir = ensureDir(path.join(root, key));
  const event = sha256(JSON.stringify([session, attempt]));
  // An immutable filename deduplicates retries after interrupted replies.
  try {
    fs.writeFileSync(path.join(dir, event), JSON.stringify({attempt, check: sha256(step.name), kind:'assertion'}), {flag:'wx', mode:0o600});
  } catch (err) {
    if (err.code !== 'EEXIST') throw err;
  }
  if (fs.readdirSync(dir).length < 2) return false;
  fs.writeFileSync(path.join(root, 'parked'), key, {mode:0o600});
  return true;
}
export const PARK_REASON = 'Repeated assertion failure. Paused on this machine until the repository revision changes.';
