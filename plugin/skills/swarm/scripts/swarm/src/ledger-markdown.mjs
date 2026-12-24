// The contribution ledger as Markdown, for pasting into a README or a release note.
import { fmtUsd } from './util.mjs';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// A handle is user-chosen text: keep it on one line and inside its table cell,
// and backslash-escape Markdown so it renders as typed rather than as links or emphasis.
const cell = (s) => String(s).replace(/\s+/g, ' ').replace(/[\\`*_[\]<>|]/g, '\\$&');

export function ledgerMarkdown(board) {
  if (!board.workers.length) return 'No merged receipts yet.\n';
  const { tasks, workers, costUsd } = board.totals;
  const lines = [
    `${plural(tasks, 'verified task')} from ${plural(workers, 'worker')}, ${fmtUsd(costUsd)} API-equivalent quota donated.`,
    '',
    '| Worker | Tasks | Donated | Agents |',
    '| --- | ---: | ---: | --- |',
  ];
  for (const w of board.workers) {
    const runners = w.runners?.length ? w.runners.map(cell).join(', ') : '-';
    lines.push(`| ${cell(w.handle || w.id)} | ${w.tasks} | ${fmtUsd(w.costUsd)} | ${runners} |`);
  }
  return lines.join('\n') + '\n';
}
