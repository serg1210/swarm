import { verifySteps, protectedGlobs } from './project.mjs';
import { matchesAny } from './util.mjs';
import { previewCommand } from './first.mjs';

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
  const tasks = starterTasks(rows).slice(0, PILOT_SIZE).map(task => ({
    task: task.ref, title: task.title, preview: previewCommand(repo, task.ref),
  }));
  return { repo, tasks, shortage: PILOT_SIZE - tasks.length };
}

export function renderPilot(plan) {
  const lines = [plan.tasks.length + ' of 5 previews available. No tasks reserved or messages sent.'];
  if (plan.shortage) lines.push('Add ' + plan.shortage + ' more small tasks before inviting a full group.');
  for (const [i, item] of plan.tasks.entries()) {
    lines.push('', (i + 1) + '. ' + item.task + ' — ' + String(item.title).replace(/\p{C}/gu, ' '), item.preview);
  }
  return lines.join('\n');
}

// Operator-confirmed CI results, one anonymous row per invitee. Never read names or logs.
export function pilotScore(reports) {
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
    if (row.verifiedPR != null) {
      const url = row.verifiedPR;
      if (typeof url !== 'string' || !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/[1-9]\d*$/.test(url) || links.has(url.toLowerCase())) {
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
