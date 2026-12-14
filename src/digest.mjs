// The nightly heartbeat: what merged in the last 24 hours, which versions moved and who did it.
// See docs/RELEASES.md, "Three layers". Counting goes through completions(), as pace does.
import { completions } from '../site/forecast.mjs';

const DAY = 24 * 3_600_000;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
// A handle is text the contributor chose: keep it inert in Markdown and never a mention.
const clean = (handle) => String(handle ?? '').replace(/[^A-Za-z0-9._-]/g, '').slice(0, 39) || 'anon';
// Names and titles can come from third-party issues: one line, Markdown punctuation escaped, and
// a zero-width space after each @ so GitHub never sees a mention.
const text = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().replace(/[\\`*_{}[\]()<>#!|~]/g, '\\$&').replace(/@/g, '@\u200b');

/** Markdown for the 24 hours up to `now`. Each task counts once, by its earliest receipt. */
export function dailyDigest({ receipts = [], projects = [], now = new Date() }) {
  const end = new Date(now).getTime();
  const date = new Date(end).toISOString().slice(0, 10);
  const history = receipts.map((r) => ({
    ref: r?.project && r?.task ? `${r.project}/${r.task}` : null,
    project: r?.project, task: r?.task, who: r?.signer?.handle, mergedAt: r?.ts,
  }));
  const today = completions(history, end).filter((r) => end - r.time < DAY);
  if (!today.length) return `# Swarm, ${date}: no merges in the last 24 hours\n`;
  const lines = [`# Swarm, ${date}: ${plural(today.length, 'task')} merged`];
  for (const p of projects) {
    const merged = today.filter((r) => r.project === p.id);
    if (!merged.length) continue;
    const titles = new Map((p.tasks || []).map((t) => [t.id, t.title]));
    lines.push('', `## ${text(p.name)}`, ...merged.map((r) => `- ${text(titles.get(r.task) ?? r.task)} (${clean(r.who)})`));
    const ids = new Set(merged.map((r) => r.task));
    const moved = (p.milestones || [])
      .map((m) => [m.title || m.id, (m.tasks || []).filter((id) => ids.has(id)).length])
      .filter(([, n]) => n);
    if (moved.length) lines.push('', ...moved.map(([title, n]) => `${text(title)}: ${plural(n, 'task')} today`));
  }
  return lines.join('\n') + '\n';
}
