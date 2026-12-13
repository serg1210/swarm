// A scorecard per author model: how often its submissions merge, what a merge costs, and how
// independent reviewers scored its work on the rubric. "How likely is this contribution to be
// good" then has an answer from track record.

import { publicModel } from './report.mjs';

const SCORES = ['correctness', 'conventions', 'currentPractice', 'tests', 'dependencies'];

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const round2 = (n) => (n == null ? null : Math.round(n * 100) / 100);

/**
 * receipts: [{ task, work, attempts, usage: { costUsd }, report?, agent }]
 * reviews:  [{ work, verdict, rubric }]
 * pulls:    [{ work, merged, closed }]; closed without merging counts as rejected
 */
export function modelScorecard({ receipts = [], reviews = [], pulls = [] }) {
  const pullByWork = new Map(pulls.map((p) => [p.work, p]));
  const rubricsByWork = new Map();
  for (const rv of reviews) {
    if (!rv?.rubric?.scores) continue;
    rubricsByWork.set(rv.work, [...(rubricsByWork.get(rv.work) || []), rv.rubric]);
  }
  const byModel = new Map();
  for (const r of receipts) {
    // A receipt is signed by its worker, not checked by us: drop control and format characters from a model name.
    // Receipts signed before cloud ids were trimmed still carry an ARN with the account number.
    const model = publicModel(String(r.report?.model || r.agent?.model || 'unknown')).replace(/\p{C}/gu, '').slice(0, 80) || 'unknown';
    if (!byModel.has(model)) byModel.set(model, []);
    byModel.get(model).push(r);
  }
  const rows = [...byModel].map(([model, list]) => {
    const pullsOf = list.map((r) => pullByWork.get(r.work));
    const merged = pullsOf.filter((p) => p?.merged).length;
    const rejected = pullsOf.filter((p) => p && p.closed && !p.merged).length;
    const cost = list.reduce((sum, r) => sum + (Number(r.usage?.costUsd) || 0), 0);
    const rubrics = list.flatMap((r) => rubricsByWork.get(r.work) || []);
    const rubric = Object.fromEntries(
      SCORES.map((k) => [k, round2(mean(rubrics.map((x) => x.scores[k]).filter((n) => Number.isFinite(n))))]),
    );
    return {
      model,
      submitted: list.length,
      merged,
      rejected,
      mergeRate: merged / list.length,
      avgAttempts: mean(list.map((r) => Number(r.attempts) || 1)),
      costPerMerged: merged ? cost / merged : null,
      ...(list.some((r) => r.usage?.costEstimated) ? { costEstimated: true } : {}), // priced from tokens (Codex)
      rubric,
    };
  });
  return rows.sort((a, b) => b.merged - a.merged || b.mergeRate - a.mergeRate);
}

/** The scorecard as plain text, one model per line. */
export function renderScorecard(rows) {
  if (!rows.length) return 'No submissions with a known model yet.';
  const width = Math.max(5, ...rows.map((r) => r.model.length));
  const n = (v) => (v == null ? '  – ' : v.toFixed(2));
  const head = `${'model'.padEnd(width)}  merged/submitted  rate  attempts  $/merged  correct  conv  practice  tests  deps`;
  return [
    head,
    ...rows.map((r) =>
      [
        r.model.padEnd(width),
        `${r.merged}/${r.submitted ?? '?'}`.padStart(16),
        (r.mergeRate == null ? '–' : `${Math.round(r.mergeRate * 100)}%`).padStart(4),
        r.avgAttempts.toFixed(1).padStart(8),
        (r.costPerMerged == null ? '–' : `${r.costEstimated ? '~' : ''}$${r.costPerMerged.toFixed(2)}`).padStart(8),
        n(r.rubric.correctness).padStart(7),
        n(r.rubric.conventions).padStart(4),
        n(r.rubric.currentPractice).padStart(8),
        n(r.rubric.tests).padStart(5),
        n(r.rubric.dependencies).padStart(4),
      ].join('  '),
    ),
  ].join('\n');
}
