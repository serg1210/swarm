// The mark every `swarm run` leaves when it ends: { ts, repo, status }, one file each run replaces.
// Unlike a history line it is written when nothing was done too, so a timer with nothing to do,
// one that fails every hour and one that stopped firing can be told apart.
import fs from 'node:fs';
import path from 'node:path';
import { SWARM_ROOT, ensureDir } from './util.mjs';

export const lastRunFile = (root = SWARM_ROOT) => path.join(root, 'last-run.json');

/** The mark on record, or null when there is none or it is not one. */
export function readLastRun(root = SWARM_ROOT) {
  try {
    const mark = JSON.parse(fs.readFileSync(lastRunFile(root), 'utf8'));
    if (!mark || typeof mark !== 'object' || Array.isArray(mark)) return null;
    if (typeof mark.ts !== 'string' || Number.isNaN(Date.parse(mark.ts)) || typeof mark.status !== 'string') return null;
    return mark;
  } catch {
    return null;
  }
}

/** Replace the mark. Written whole or not at all; a mark that cannot be written is skipped silently. */
export function writeLastRun({ repo = null, status }, root = SWARM_ROOT) {
  const file = lastRunFile(root);
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    ensureDir(root);
    fs.writeFileSync(tmp, JSON.stringify({ ts: new Date().toISOString(), repo: repo ?? null, status: String(status) }) + '\n');
    fs.renameSync(tmp, file);
    return true;
  } catch {
    try {
      fs.rmSync(tmp, { force: true });
    } catch {
      // Nothing more to clean up.
    }
    return false;
  }
}
