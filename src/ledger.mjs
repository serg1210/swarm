// The contribution ledger is the set of signed receipts merged into the repository.
import { c, fmtUsd } from './util.mjs';
import { publicModel } from './report.mjs';

// Public totals stay measured: an estimated cost (Codex, priced from tokens) counts as 0, as before.
const measured = (r) => (r.usage?.costEstimated ? 0 : r.usage?.costUsd || 0);

/** Input plus output tokens, or 0 when a receipt reports no usable counts. Some hosts use zeroes for missing usage. */
function reportedTokens(r) {
  const { inputTokens: input, outputTokens: output } = r.usage || {};
  return [input, output].every(v => Number.isSafeInteger(v) && v >= 0) ? input + output : 0;
}

export function leaderboard(receipts) {
  const valid = receipts.filter((r) => r.valid && r.kind === 'receipt');
  const workers = new Map();
  for (const r of valid) {
    const w = workers.get(r.signer.id) || { id: r.signer.id, handle: r.signer.handle, tasks: 0, costUsd: 0, linesChanged: 0, runners: new Set(), last: r.ts };
    w.tasks += 1;
    w.costUsd += measured(r);
    w.linesChanged += r.linesChanged || 0;
    w.runners.add(r.agent?.runner);
    w.handle = r.signer.handle;
    if (String(r.ts) > String(w.last)) w.last = r.ts;
    workers.set(r.signer.id, w);
  }
  const rows = [...workers.values()]
    .map((w) => ({ ...w, runners: [...w.runners].filter(Boolean).sort(), costUsd: Math.round(w.costUsd * 100) / 100 }))
    .sort((a, b) => b.tasks - a.tasks || b.costUsd - a.costUsd);
  const tokens = (r) => (r.usage?.inputTokens || 0) + (r.usage?.outputTokens || 0);
  // Per-project totals over every valid receipt, so the page does not depend on the capped `recent` list.
  // `hours` buckets the last 8 days by UTC hour, which is what the page projects a daily and weekly pace from.
  // No prototype: project ids come from repositories, and one named `constructor` must be only a key.
  const byProject = Object.create(null);
  const cutoff = Date.now() - 8 * 86_400_000;
  const week = Date.now() - 7 * 86_400_000;
  for (const r of valid) {
    const p = (byProject[r.project] ||= { tasks: 0, costUsd: 0, tokens: 0, tokenReports: 0, tokensPerTask: 0, linesChanged: 0, people: new Set(), agents: new Set(), weekAgents: new Set(), workers: new Map(), first: r.ts, last: r.ts, hours: Object.create(null) });
    p.tasks += 1;
    p.costUsd += measured(r);
    p.tokens += tokens(r);
    // A sum until every receipt is read, then the average below.
    const reported = reportedTokens(r);
    if (reported) p.tokenReports += 1;
    p.tokensPerTask += reported;
    p.linesChanged += r.linesChanged || 0;
    p.people.add(r.signer.handle);
    p.agents.add(r.signer.id);
    if (Date.parse(r.ts) > week) p.weekAgents.add(r.signer.id);
    const w = p.workers.get(r.signer.id) || { id: r.signer.id, handle: r.signer.handle, tasks: 0, costUsd: 0, linesChanged: 0, runners: new Set() };
    w.tasks += 1;
    w.costUsd += measured(r);
    w.linesChanged += r.linesChanged || 0;
    w.runners.add(r.agent?.runner);
    p.workers.set(r.signer.id, w);
    if (String(r.ts) > String(p.last)) p.last = r.ts;
    if (String(r.ts) < String(p.first)) p.first = r.ts;
    if (Date.parse(r.ts) > cutoff) {
      const h = (p.hours[new Date(r.ts).toISOString().slice(0, 13)] ||= { costUsd: 0, tasks: 0 });
      h.costUsd = Math.round((h.costUsd + measured(r)) * 10000) / 10000;
      h.tasks += 1;
    }
  }
  for (const p of Object.values(byProject)) {
    p.costUsd = Math.round(p.costUsd * 100) / 100;
    p.tokensPerTask = p.tokenReports ? Math.round(p.tokensPerTask / p.tokenReports) : null;
    p.people = [...p.people].sort();
    p.agents = [...p.agents].sort();
    p.weekAgents = [...p.weekAgents].sort();
    p.workers = [...p.workers.values()]
      .map((w) => ({ ...w, runners: [...w.runners].filter(Boolean).sort(), costUsd: Math.round(w.costUsd * 100) / 100 }))
      .sort((a, b) => b.tasks - a.tasks || b.costUsd - a.costUsd);
  }
  return {
    generatedAt: new Date().toISOString(),
    byProject,
    totals: {
      tasks: valid.length,
      workers: rows.length,
      costUsd: Math.round(valid.reduce((n, r) => n + measured(r), 0) * 100) / 100,
      invalidReceipts: receipts.length - valid.length,
    },
    workers: rows,
    recent: valid
      .slice(-20)
      .reverse()
      .map((r) => ({ task: `${r.project}/${r.task}`, worker: r.signer.id, handle: r.signer.handle, runner: r.agent?.runner, model: r.agent?.model && publicModel(String(r.agent.model)), costUsd: r.usage?.costUsd ?? null, ...(r.usage?.costEstimated ? { costEstimated: true } : {}), tokens: tokens(r), linesChanged: r.linesChanged || 0, ts: r.ts })),
  };
}

// Only sanitize untrusted fields at the terminal boundary. Preserve signed data and host colors.
const terminalField = value => String(value).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ');

export function renderLeaderboard(board) {
  const lines = [
    `${c.bold('Swarm ledger')}: ${board.totals.tasks} verified task(s) from ${board.totals.workers} worker(s), ${fmtUsd(board.totals.costUsd)} API-equivalent quota donated`,
    '',
  ];
  if (!board.workers.length) lines.push(c.dim('  No merged receipts yet.'));
  board.workers.forEach((w, i) => {
    lines.push(`  ${String(i + 1).padStart(2)}. ${terminalField(w.handle).padEnd(18)} ${c.dim(w.id)}  ${String(w.tasks).padStart(3)} task(s)  ${fmtUsd(w.costUsd).padStart(8)}  ${c.dim(w.runners.map(terminalField).join(','))}`);
  });
  for (const [id, p] of Object.entries(board.byProject || {})) {
    if (!p.tasks) continue;
    const cost = p.tokenReports
      ? `${p.tokensPerTask.toLocaleString('en-US')} tokens per merged task (${p.tokenReports} of ${p.tasks} report tokens)`
      : `tokens not reported (${p.tasks} merged)`;
    lines.push(`  ${terminalField(id)}: ${cost}`);
  }
  return lines.join('\n');
}

const validId = value => typeof value === 'string' && /^[a-z0-9][a-z0-9-]*$/.test(value);

/** Choose by signing time across all filtered receipts, including those outside board.recent. */
export function personalLedgerNote(receipts, workerId) {
  if (!workerId) return null;
  let latest = -Infinity, ref;
  for (const r of receipts) {
    if (r.valid !== true || r.kind !== 'receipt' || r.signer?.id !== workerId) continue;
    if (!validId(r.project) || !validId(r.task) || typeof r.ts !== 'string') continue;
    const time = Date.parse(r.ts);
    if (!Number.isFinite(time) || time <= latest) continue;
    // Date.parse silently rolls some impossible days into the following month.
    const day = r.ts.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}T/.test(r.ts) || new Date(day).toISOString().slice(0, 10) !== day) continue;
    latest = time;
    ref = `${r.project}/${r.task}`;
  }
  if (!ref) return null;
  return `Your contribution to ${ref} was merged.\nPreview work from your selected projects with swarm first, or see timer instructions with swarm schedule.`;
}

/** Count a task once even if two receipts exist. */
export function receiptImpact(receipts) {
  const tasks = new Set();
  let total = 0, reports = 0, tokens = 0;
  for (const r of receipts) {
    if (!r.valid || r.kind !== 'receipt' || !r.project || !r.task) continue;
    total++;
    tasks.add(r.project + '/' + r.task);
    const reported = reportedTokens(r);
    if (!reported || !Number.isSafeInteger(tokens + reported)) continue;
    reports++;
    tokens += reported;
  }
  return { merged: tasks.size, receipts: total, reports, tokens: reports ? tokens : null };
}
