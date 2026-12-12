import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { pilotScore } from './pilot.mjs';
import { validateRepo } from './sponsor.mjs';

const DAY = 24 * 60 * 60 * 1000;
const issue = n => Number.isSafeInteger(n) && n > 0;
const record = row => row !== null && typeof row === 'object' && !Array.isArray(row);

function timestamp(value) {
  const parts = typeof value === 'string' && /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,3}))?Z$/.exec(value);
  if (!parts) throw new Error('Expected a UTC timestamp ending in Z.');
  const ms = Date.parse(value);
  // Date.parse normalizes invalid calendar days and 24:00 to the next day.
  if (!Number.isFinite(ms) || new Date(ms).toISOString() !== parts[1] + '.' + (parts[2] || '').padEnd(3, '0') + 'Z') {
    throw new Error('Invalid calendar date or time.');
  }
  return ms;
}

function countAttempt(row, end, counts) {
  if (!record(row) || typeof row.unaided !== 'boolean') throw new Error('Each attempt needs a boolean unaided.');
  if (row.unaided) counts.unaided++;
  const start = row.startedAt === undefined ? null : timestamp(row.startedAt);
  const pr = row.verifiedPrAt === undefined ? null : timestamp(row.verifiedPrAt);
  const merge = row.mergedAt === undefined ? null : timestamp(row.mergedAt);
  if (start !== null) {
    if (start > end) throw new Error('Start after reporting time.');
    counts.started++;
  }
  if (pr !== null) {
    if (start === null || pr < start || pr > end) throw new Error('PR outside the attempt window.');
    counts.verifiedPrs++;
  }
  if (merge !== null) {
    if (pr === null || merge < pr || merge > end) throw new Error('Merge outside the verified PR window.');
    if (typeof row.independent !== 'boolean') throw new Error('Mark each merge independent or not.');
    if (row.independent && merge - pr <= DAY) counts.independentMerges24h++;
  } else if (row.independent !== undefined) throw new Error('Independence requires a merge.');
}

function adoptionStatus(row, end) {
  if (!issue(row.issue) || !Number.isFinite(row.setupMinutes) || row.setupMinutes < 0) {
    throw new Error('Expected an issue number and nonnegative setup minutes.');
  }
  const merge = timestamp(row.mergedAt);
  if (merge > end) throw new Error('First merge after reporting time.');
  const deadline = merge + 7 * DAY;
  const next = row.next;
  if (next !== undefined) {
    if (!record(next) || !issue(next.issue)) throw new Error('Invalid follow-up issue.');
    const request = timestamp(next.requestedAt);
    if (next.issue !== row.issue && request > merge && request <= deadline && request <= end) return 'repeated';
  }
  return end < deadline ? 'pending' : 'expired';
}

// Who brought whom, by pilot slot only. Every referrer must be another participant in this
// log, and following referrers must never come back to where it started.
function referrals(attempts) {
  const by = new Map(attempts.map(row => [row.slot, row.invitedBySlot]));
  for (const [slot, from] of by) {
    if (from === undefined) continue;
    if (from === slot || !by.has(from)) throw new Error('Invalid referral.');
    let at = from;
    for (let steps = 0; at !== undefined; steps++) {
      if (at === slot || steps > by.size) throw new Error('Invalid referral.');
      at = by.get(at);
    }
  }
  const referred = attempts.filter(row => row.invitedBySlot !== undefined);
  return { joined: referred.length, verifiedPrs: referred.filter(row => row.verifiedPR != null).length };
}

// Manually confirmed events only. A volunteer's attempt and a repository's
// first outside merge belong to separate cohorts, with separate denominators.
export function pilotOutcomes(log, asOf) {
  const end = timestamp(asOf);
  if (!record(log) || !Array.isArray(log.attempts) || !Array.isArray(log.adoptions)) {
    throw new Error('Expected attempts and adoptions arrays.');
  }
  const { attempts, adoptions } = log;
  // Preserve duplicate slot and PR checks when reusing the five-person pilot log.
  const referred = attempts.some(row => row?.invitedBySlot !== undefined);
  // Referrals point at pilot slots, so every attempt then needs a valid one.
  if (referred || attempts.some(row => row?.slot !== undefined || row?.verifiedPR !== undefined || row?.minutes !== undefined)) {
    pilotScore(log);
  }
  const counts = {
    invited: attempts.length, unaided: 0, started: 0, verifiedPrs: 0, independentMerges24h: 0,
    repeated: 0, pending: 0, expired: 0, setupMinutes: 0,
  };
  for (const row of attempts) countAttempt(row, end, counts);
  const repos = new Set();
  for (const row of adoptions) {
    if (!record(row)) throw new Error('Expected an adoption record.');
    const repo = validateRepo(row.repo).toLowerCase();
    if (repos.has(repo)) throw new Error('Duplicate adoption repository.');
    repos.add(repo);
    counts[adoptionStatus(row, end)]++;
    counts.setupMinutes += row.setupMinutes;
    if (!Number.isFinite(counts.setupMinutes)) throw new Error('Total setup minutes out of range.');
  }
  return referred ? { ...counts, referrals: referrals(attempts) } : counts;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [, , file, asOf] = process.argv;
  if (process.argv.length !== 4) {
    console.error('Usage: node src/pilot-outcomes.mjs FILE AS_OF');
    process.exitCode = 1;
  } else {
    try {
      const log = JSON.parse(readFileSync(file, 'utf8'));
      console.log(JSON.stringify(pilotOutcomes(log, asOf)));
    } catch {
      // File errors and parser diagnostics can contain private paths or raw rows.
      console.error('Could not score the pilot. Check the file, event order and UTC reporting time.');
      process.exitCode = 1;
    }
  }
}
