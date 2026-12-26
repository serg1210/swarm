// One stats view for three places: a terminal (text with bars), a connector reply the host app
// can draw, and a self-contained HTML page. Built from the ledger of merged receipts and the
// project files, so every number is one a reader can check in the repository.

import { hallOfFame } from './fame.mjs';
import { pace } from './pace.mjs';
import { keptText, promiseLine } from './promise-line.mjs';

const usd = (n) => '$' + (Number(n) || 0).toFixed(2);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * A text progress bar: `█` for the done share, `░` for the rest. Full only at 1 and empty only
 * at 0, so 98% never looks finished and 1 of 50 never looks untouched.
 */
export function bar(fraction, width = 20) {
  const f = Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : 0;
  let filled = Math.round(f * width);
  if (f > 0 && f < 1 && width >= 2) filled = Math.min(width - 1, Math.max(1, filled));
  return '█'.repeat(filled) + '░'.repeat(width - filled);
}

/**
 * board:    leaderboard() from src/ledger.mjs
 * projects: [{ id, name, tasks: [{ state }], milestone?, milestones?, history?, vision?, backlog? }] as `swarm site-data` writes them
 * me:       this machine's worker id, or null
 * models:   modelScorecard() rows from src/scorecard.mjs
 */
export function buildStats({ board, projects = [], me = null, models = [], now = new Date() }) {
  const end = new Date(now).getTime();
  const since = end - 7 * 86_400_000;
  let week = 0;
  for (const p of Object.values(board.byProject || {})) {
    for (const [hour, bucket] of Object.entries(p.hours || {})) {
      const start = Date.parse(`${hour}:00:00Z`);
      // A worker's clock can be wrong: like pace, ignore work dated in the future.
      if (start > since && start <= end) week += bucket.tasks || 0;
    }
  }
  // Ranked as people, the way the hall of fame ranks them: one volunteer may run several workers.
  const people = hallOfFame(board, { now, limit: Infinity });
  const mine = me ? people.find((p) => p.ids.includes(me)) : null;
  return {
    totals: { tasks: board.totals?.tasks || 0, workers: board.totals?.workers || 0, costUsd: board.totals?.costUsd || 0 },
    week: { tasks: week },
    pace: pace({ history: projects.flatMap((p) => p.history || []), now }),
    projects: projects.map((p) => {
      const done = p.tasks.filter((t) => t.state === 'done').length;
      const total = p.tasks.length;
      const deliveries = (p.milestones ?? []).filter(m => m.delivery).map(m => ({ id: m.id, benefit: m.benefit, ...m.delivery }));
      return {
        id: p.id, name: p.name, done, total, fraction: total ? done / total : 0, milestone: p.milestone || null,
        ...(p.vision && { vision: p.vision }),
        ...(p.milestones?.length && p.backlog > 0 && { backlog: p.backlog }),
        ...(deliveries.length && { deliveries }),
        ...(p.promises && { promises: p.promises }), pace: pace({ history: p.history || [], now }),
      };
    }),
    me: me == null ? null : mine ? { id: me, handle: mine.handle, rank: mine.rank, tasks: mine.tasks, costUsd: mine.costUsd, linesChanged: mine.linesChanged } : { id: me, handle: null, rank: null, tasks: 0, costUsd: 0, linesChanged: 0 },
    people: people.length,
    models,
  };
}

function promiseLines(p) {
  const promise = p.milestone?.promise;
  const releases = (p.deliveries ?? []).map(d => {
    const status = d.state === 'available' ? d.verifiedAt + ' · ' + d.url : d.state;
    return d.id + ' · Release target ' + d.targetAt + ' · ' + status;
  });
  return [promise && promiseLine(promise), ...releases, p.promises && keptText(p.promises)].filter(Boolean);
}

/** What the project is building toward, on one line, and the work no milestone counts. */
function visionLines(p) {
  const vision = String(p.vision ?? '').replace(/[\s\p{Cc}\p{Cf}]+/gu, ' ').trim();
  return [vision && `Vision: ${vision}`, p.backlog > 0 && `${plural(p.backlog, 'unfinished task')} in no milestone`].filter(Boolean);
}

/** The estimated tokens the current milestone still needs, to three significant digits, or ''. */
function tokensLeftLine({ effort }) {
  if (!Number.isFinite(effort?.tokens) || effort.tokens <= 0) return '';
  return `About ${Number(effort.tokens.toPrecision(3)).toLocaleString('en-US')} tokens left to 100%`;
}

/** The stats as plain text, for a terminal or a code block. */
export function renderStats(stats) {
  const lines = [`Swarm: ${plural(stats.totals.tasks, 'task')} merged by ${plural(stats.totals.workers, 'worker')}, ${usd(stats.totals.costUsd)} donated`, `This week: ${plural(stats.week.tasks, 'task')} merged`];
  if (stats.pace) lines.push(`Pace: ${stats.pace.text}`);
  if (stats.projects.length) lines.push('');
  const width = Math.max(0, ...stats.projects.map((p) => p.name.length));
  for (const p of stats.projects) {
    const m = p.milestone;
    // With a milestone, the bar is the next version only, so a growing backlog never moves it.
    if (!m) lines.push(`${p.name.padEnd(width)}  ${bar(p.fraction)}  ${p.done}/${p.total}`);
    else {
      lines.push(`${p.name.padEnd(width)}  ${bar(m.percent / 100)}  ${m.percent}% ${m.title}`);
      lines.push(`${' '.repeat(width)}  ${m.eta || 'no pace yet'}${m.benefit ? `. At 100%: ${m.benefit}` : ''}`);
      const tokensLeft = tokensLeftLine(m);
      if (tokensLeft) lines.push(`${' '.repeat(width)}  ${tokensLeft}`);
      if (m.forecast?.basis?.[0]) lines.push(`${' '.repeat(width)}  ${m.forecast.basis[0]}`);
    }
    for (const line of promiseLines(p)) lines.push(`${' '.repeat(width)}  ${line}`);
    if (p.pace) lines.push(`${' '.repeat(width)}  Pace: ${p.pace.text}`);
    for (const line of visionLines(p)) lines.push(`${' '.repeat(width)}  ${line}`);
  }
  if (stats.me) {
    lines.push('');
    lines.push(stats.me.rank ? `You: #${stats.me.rank} of ${stats.people}, ${plural(stats.me.tasks, 'task')}, ${usd(stats.me.costUsd)}` : 'You: not on the board yet. One merged task puts you there.');
  }
  return lines.join('\n');
}

/** A complete, self-contained page: no scripts, no external resources, light and dark. */
export function statsHtml(stats) {
  const rows = stats.projects
    .map((p) => {
      const m = p.milestone;
      const tokensLeft = m && tokensLeftLine(m);
      return `<section><h2>${esc(p.name)}</h2>
${
        m
          ? `<p><progress value="${esc(m.percent)}" max="100">${esc(m.percent)}%</progress> <span>${esc(m.percent)}% ready: ${esc(m.title)}</span></p>
<p class="m">${esc(m.eta || 'no pace yet')}${m.benefit ? `. At 100%: ${esc(m.benefit)}` : ''}</p>${tokensLeft ? `\n<p class="m">${esc(tokensLeft)}</p>` : ''}
${m.forecast?.basis?.[0] ? `<p class="m">${esc(m.forecast.basis[0])}</p>` : ''}
<p><span>${p.done} of ${p.total} tasks merged in the whole project</span></p>`
          : `<p><progress value="${p.done}" max="${p.total}">${p.done} of ${p.total}</progress> <span>${p.done} of ${p.total} tasks merged</span></p>`
      }${promiseLines(p).map(line => `\n<p class="m">${esc(line)}</p>`).join('')}${p.pace ? `\n<p class="m">Pace: ${esc(p.pace.text)}</p>` : ''}${visionLines(p).map(line => `\n<p class="m">${esc(line)}</p>`).join('')}</section>`;
    })
    .join('\n');
  const me = stats.me
    ? `<p class="me">${stats.me.rank ? `You: #${stats.me.rank} of ${stats.people}, ${plural(stats.me.tasks, 'task')}, ${usd(stats.me.costUsd)}` : 'You: not on the board yet. One merged task puts you there.'}</p>`
    : '';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Swarm stats</title>
<style>
:root { --paper: #fafaf7; --ink: #26302a; --muted: #5c665e; --moss: #2a7347; --track: #dfe5da; color-scheme: light dark; }
@media (prefers-color-scheme: dark) { :root { --paper: #141815; --ink: #e4e9e3; --muted: #98a39a; --moss: #7cc48f; --track: #2d362f; } }
body { margin: 0; padding: 24px 16px; background: var(--paper); color: var(--ink); font: 15px/1.5 system-ui, sans-serif; }
main { max-width: 640px; margin: 0 auto; }
h1 { font-size: 22px; margin: 0 0 4px; } h2 { font-size: 16px; margin: 20px 0 6px; }
.muted, span { color: var(--muted); }
progress { width: 60%; height: 10px; vertical-align: middle; accent-color: var(--moss); }
.me { margin-top: 24px; font-weight: 600; }
</style></head>
<body><main>
<h1>Swarm stats</h1>
<p class="muted">${plural(stats.totals.tasks, 'task')} merged by ${plural(stats.totals.workers, 'worker')}, ${usd(stats.totals.costUsd)} donated. This week: ${plural(stats.week.tasks, 'task')} merged.</p>
${rows}
${me}
</main></body></html>
`;
}
