// Markdown only. The maintainer decides when and where to publish it.
import { completions } from '../site/forecast.mjs';
import { dayText, marginText } from '../site/promise.mjs';

const HOUR = 3_600_000;
const LAST_DATE = 8.64e15; // Maximum JS Date. A draft has no ship time to use as a cutoff.
const count = n => `${n} task${n === 1 ? '' : 's'}`;
// From 999,500 thousands would round to "1000k".
const tokens = n => n >= 999_500 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n);
const amount = n => Number.isFinite(n) && n >= 0 ? n : 0;
const handle = value => String(value ?? '').replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 39) || 'anon';
// Imported titles can contain Markdown, newlines or GitHub mentions.
const text = value => String(value ?? '').replace(/\s+/g, ' ').trim().replace(/[\\`*_{}[\]()<>#!|~]/g, '\\$&').replace(/@/g, '@\u200b');

// Preserve fragments, query strings and underscores verbatim in Markdown and share text.
// Reject credentials, terminal controls, hidden direction changes and embedded Markdown links.
export function safeBuildUrl(value) {
  if (typeof value !== 'string' || value.length > 300 || !/^https:\/\/[^/]/.test(value) ||
      /[\s\\<>"`\x00-\x1f\x7f-\x9f\u200b-\u200f\u202a-\u202e\u2060-\u2069]|\]\(/.test(value)) return null;
  try {
    const url = new URL(value);
    return url.username || url.password ? null : value;
  } catch { return null; }
}

export function releaseNotes({ milestone, tasks, receipts, promise = null, shippedAt, draft = false }) {
  const lines = [`# ${text(milestone.title)}`, '', text(milestone.benefit), ''];
  if (draft) lines.push('Draft — availability unverified.', '');
  if (milestone.stage) lines.push(`Stage: ${text(milestone.stage)}`);
  const demo = !draft && safeBuildUrl(milestone.demo);
  if (demo) lines.push(`Try it: ${demo}`);
  if (promise && !draft) {
    const margin = (Date.parse(promise.promiseAt) - Date.parse(shippedAt)) / HOUR;
    const hours = Math.round((Date.parse(shippedAt) - Date.parse(promise.openedAt)) / HOUR);
    lines.push(`Promised ${dayText(promise.promiseAt)}, shipped ${dayText(shippedAt)}: ${marginText(margin)}.`, `Open to ship: ${hours} hours.`);
  }
  if (lines.at(-1)) lines.push('');
  lines.push("## What's in it", '', ...tasks.map(t => `- ${text(t.outcome) || text(t.title)}`));

  // As in the digest, the same task can earn credit only once, even with several receipts.
  const refs = new Set(tasks.map(t => t.ref));
  const history = receipts.map(r => ({ ref: `${r.project}/${r.task}`, mergedAt: r.ts, receipt: r })).filter(r => refs.has(r.ref));
  const first = completions(history, shippedAt ?? LAST_DATE);
  const credits = new Map();
  let total = 0, cost = 0;
  for (const { receipt } of first) {
    const name = handle(receipt.signer?.handle);
    // As in hallOfFame, one volunteer may have signed work from several machines.
    const key = name.toLowerCase();
    const person = credits.get(key) || { name, tasks: 0 };
    person.tasks++;
    credits.set(key, person);
    const usage = receipt.usage || {};
    total += amount(usage.inputTokens) + amount(usage.outputTokens);
    // Match the public ledger: only measured costs count towards donated quota.
    if (!usage.costEstimated) cost += amount(usage.costUsd);
  }
  lines.push('', '## Built by', '');
  const ranked = [...credits.values()].sort((a, b) => b.tasks - a.tasks || a.name.localeCompare(b.name, 'en'));
  for (const row of ranked) lines.push(`- ${row.name} (${count(row.tasks)})`);
  lines.push('', `${count(first.length)} · ${tokens(total)} tokens · $${cost.toFixed(2)} of donated quota`);
  return lines.join('\n') + '\n';
}

/** A final merge permits a draft. Only delivery evidence supplies the ship date. */
export function milestoneNotes(milestone, receipts) {
  if (!milestone.complete) throw new Error(`Milestone "${milestone.id}" is incomplete.`);
  const { delivery, tasks, promise } = milestone;
  const shippedAt = delivery?.state === 'available' && Number.isFinite(Date.parse(delivery.verifiedAt)) ? delivery.verifiedAt : null;
  return releaseNotes({
    milestone: { ...milestone, demo: shippedAt ? delivery.url : null },
    tasks,
    receipts: receipts.filter(r => r.valid && r.kind === 'receipt'),
    promise: shippedAt && (delivery.openedAt || promise?.openedAt)
      ? { openedAt: delivery.openedAt || promise.openedAt, promiseAt: delivery.targetAt || promise?.promiseAt } : null,
    shippedAt,
    draft: !shippedAt,
  });
}
