// Local planning hints only. A hold never changes a claim, issue or task.
import fs from 'node:fs';
import path from 'node:path';
import { ensureDir, sha256, SWARM_HOME } from './util.mjs';

const dir = path.join(SWARM_HOME, 'draft-holds');
// Longer than the gap between daily runs: one that expired sooner sent every run back to the same issue.
export const lifetime = 7 * 24 * 60 * 60 * 1000;
const limit = 128;

// Persist no issue prose. A repository replacement can reuse numbers but not
// GitHub issue identities. A new checkout or edited request deserves a new look.
function key({ board, mirror, project, issue }) {
  const repo = board.repo.toLowerCase();
  const id = issue.id || issue.node_id;
  if (!id || !mirror.base || issue.html_url?.toLowerCase() !== 'https://github.com/' + repo + '/issues/' + issue.number) return null;
  return sha256(JSON.stringify([repo, project.id, mirror.base, id, issue.number, issue.title, issue.body]));
}

export function draftHeld(context, now = Date.now()) {
  const name = key(context);
  if (!name) return false;
  try {
    const stat = fs.lstatSync(path.join(dir, name));
    const age = now - Math.floor(stat.mtimeMs);
    return stat.isFile() && age >= 0 && age < lifetime;
  } catch {
    return false;
  }
}

// Separate empty files let concurrent planners record different issues without
// replacing each other's state. Expiry is checked even on read-only previews.
export function holdDraft(context) {
  const name = key(context);
  if (!name) return false;
  try {
    const now = Date.now();
    const records = fs.readdirSync(ensureDir(dir)).filter(n => /^[a-f0-9]{64}$/.test(n))
      .map(n => ({ name: n, time: fs.lstatSync(path.join(dir, n), { throwIfNoEntry: false })?.mtimeMs }))
      .filter(r => Number.isFinite(r.time)).sort((a, b) => b.time - a.time);
    for (const [i, record] of records.entries()) {
      if (i >= limit - 1 || now - record.time >= lifetime || Math.floor(record.time) > now) {
        fs.rmSync(path.join(dir, record.name), { force: true });
      }
    }
    fs.writeFileSync(path.join(dir, name), '', { flag: 'wx', mode: 0o600 });
    return true;
  } catch {
    // A failed local cache write must not turn an abstention into a retry.
    return false;
  }
}
