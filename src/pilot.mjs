import { verifySteps, protectedGlobs } from './project.mjs';
import { matchesAny } from './util.mjs';
import { previewCommand } from './first.mjs';
import { SITE } from './offers.mjs';
import { slug } from './catalog-entries.mjs';

export const PILOT_SIZE = 5;
const text = x => typeof x === 'string' && x.trim().length > 0;

// The pilot needs distinct, unclaimed work even if the project allows replicas.
export function starterTasks(rows) {
  const starters = new Map();
  for (const { project, task, state, claims } of rows) {
    if (state !== 'open' || claims?.length || task.size !== 'S') continue;
    if (!Array.isArray(task.paths) || !task.paths.length || !task.paths.every(text)) continue;
    const editable = task.paths.some(p => !matchesAny(p.replace(/\*\*|\*|\?/g, 'sample'), protectedGlobs(project)));
    const checks = verifySteps(project, task);
    if (!editable || !checks.length || checks.some(s => !text(s?.name) || !text(s.run))) continue;
    starters.set(task.ref, task);
  }
  return [...starters.values()];
}

export function pilotPlan(repo, rows) {
  const preferred = t => t.feature === 'First contribution' ? 1 : 0;
  const tasks = starterTasks(rows).sort((a, b) => preferred(b) - preferred(a)).slice(0, PILOT_SIZE).map(task => ({
    task: task.ref, title: task.title, preview: previewCommand(repo, task.ref),
  }));
  return { repo, tasks, shortage: PILOT_SIZE - tasks.length };
}

// The public board opens one task from ?task=<ref>. Only this repository's tasks are on it.
const BOARD_REPO = 'serg1210/swarm';
const BOARD_REF = /^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*$/;

export function renderPilot(plan) {
  const board = plan.repo === BOARD_REPO;
  const lines = [plan.tasks.length + ' of 5 previews available. No tasks reserved or messages sent.'];
  if (plan.shortage) lines.push('Add ' + plan.shortage + ' more small tasks before inviting a full group.');
  for (const [i, item] of plan.tasks.entries()) {
    lines.push('', (i + 1) + '. ' + item.task + ' — ' + String(item.title).replace(/\p{C}/gu, ' '));
    if (board && BOARD_REF.test(item.task)) lines.push(SITE + '?task=' + item.task);
    lines.push(item.preview);
  }
  if (board && plan.shortage) lines.push('', 'Anyone without a slot can test Swarm in a browser: ' + SITE + '#help');
  return lines.join('\n');
}

function isTimestamp(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) return false;
  return Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === (value.includes('.') ? value : value.slice(0, -1) + '.000Z');
}

// Operator-confirmed CI results, one anonymous row per invitee. Never read names or logs.
export function pilotScore(log) {
  // The offline repeat-request study can reuse these attempts.
  const reports = log?.attempts;
  if (!Array.isArray(reports) || reports.length > PILOT_SIZE) throw new Error('Supply up to five pilot reports.');
  const slots = new Set(), links = new Set(), minutes = [];
  let unaided = 0;
  for (const row of reports) {
    if (!Number.isInteger(row?.slot) || row.slot < 1 || row.slot > PILOT_SIZE || slots.has(row.slot)) {
      throw new Error('Each pilot slot must be a different number from 1 to 5.');
    }
    slots.add(row.slot);
    if (typeof row.unaided !== 'boolean') throw new Error('Mark unaided true or false.');
    if (row.unaided) unaided++;
    if ((row.verifiedPR != null) !== (row.verifiedPrAt != null)) throw new Error('Include both the verified PR URL and check time.');
    if (row.startedAt != null && !isTimestamp(row.startedAt)) throw new Error('Use a UTC start time.');
    if (row.verifiedPR != null) {
      if (![row.startedAt, row.verifiedPrAt].every(isTimestamp) || Date.parse(row.verifiedPrAt) < Date.parse(row.startedAt)) throw new Error('Use ordered UTC start and verification times.');
      const url = row.verifiedPR;
      const [, repo, pull] = (typeof url === 'string' && url.match(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/pull\/([1-9]\d*)$/)) || [];
      if (!slug(repo) || !Number.isSafeInteger(Number(pull)) || links.has(url.toLowerCase())) {
        throw new Error('Use a different canonical GitHub pull request URL for each verified result.');
      }
      links.add(url.toLowerCase());
    }
    if (row.minutes != null) {
      if (!row.verifiedPR || !Number.isFinite(row.minutes) || row.minutes < 0) throw new Error('Minutes require a verified PR and a non-negative elapsed time.');
      minutes.push(row.minutes);
    }
  }
  minutes.sort((a, b) => a - b);
  const half = Math.floor(minutes.length / 2);
  const medianMinutes = minutes.length ? (minutes[half] + minutes[minutes.length - 1 - half]) / 2 : null;
  return { reports: slots.size, unaided, verified: links.size, timed: minutes.length, medianMinutes,
    targetMet: slots.size === PILOT_SIZE && unaided >= 4 && links.size >= 3 };
}
