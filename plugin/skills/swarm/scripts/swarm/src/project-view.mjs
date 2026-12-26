import { slug, validTask } from './catalog-entries.mjs';
import { runResult } from './run-result.mjs';

// Everything a view can see. Leave out worker keys, handles, prompts, logs,
// paths, account details, and free-form output from GitHub and the runner.
const clean = value => Array.from(String(value ?? '').replace(/[\s\p{Cc}\p{Cf}]+/gu, ' ').trim()).slice(0, 260).join('');
const positive = n => Number.isSafeInteger(n) && n > 0;
const states = ['open', 'working', 'review', 'done'];

export function projectSnapshot(repo, p, { receipts, claims, worker, rows = [] }) {
  const earned = new Set(receipts.filter(r => worker && r.valid && r.kind === 'receipt' && r.project === p.id && r.signer?.id === worker).map(r => r.task));
  const current = p.milestones.find(m => m.id === p.currentMilestone);
  const scope = new Set(current?.tasks.map(t => t.ref));
  const availability = new Map(rows.map(r => [r.task.ref, r.state]));
  const tasks = p.tasks.filter(t => validTask(t.ref)).map(t => {
    const active = claims?.get(t.ref) || [];
    const pr = active.find(c => c.submitted && positive(c.number))?.number;
    const unavailable = t.state === 'open' && (!claims || ['unpublished', 'stuck'].includes(availability.get(t.ref)));
    return {
      ref: t.ref, title: clean(t.title) || t.ref, outcome: clean(t.outcome),
      state: unavailable || !states.includes(t.state) ? 'other' : t.state,
      mine: t.state === 'done' ? earned.has(t.ref.split('/')[1]) : active.some(c => c.mine),
      ...(pr ? { pr } : {}), ...(scope.has(t.ref) ? { milestone: true } : {}),
    };
  });
  return {
    repo: slug(repo) ? repo : null, project: p.id, name: clean(p.name), vision: clean(p.vision || p.description),
    at: new Date().toISOString(), boardAvailable: Boolean(claims), tasks,
    milestone: current ? {
      title: clean(current.title), benefit: clean(current.benefit), percent: current.percent,
      done: current.done, total: current.total, estimate: clean(current.forecast?.likelyText),
    } : null,
  };
}

export function projectView(snapshot, { task, run, github } = {}) {
  const tasks = snapshot.tasks.map(t => ({ ...t }));
  const focus = task ? tasks.find(t => t.ref === task) :
    tasks.find(t => t.mine && ['working', 'review'].includes(t.state)) ||
    tasks.find(t => t.state === 'working') || tasks.find(t => t.state === 'review') ||
    tasks.find(t => t.state === 'open' && t.milestone) || tasks.find(t => t.state === 'open') || tasks.at(-1);
  if (task && !focus) throw new Error('The task is outside this project.');
  // A task can have several attempts. Its current PR and this run's PR
  // can differ even when the ledger already credits a successful attempt.
  let focusPr = run ? undefined : focus?.pr;
  let status = '';
  let stage = 0;
  if (run && focus) {
    if (run.running) {
      stage = Math.max(0, Math.min(4, (run.step || 0) - 3));
      status = ['Preparing the run', 'Claiming task', 'Writing changes', 'Checking locally', 'Submitting changes'][stage];
      if (stage > 1 && focus.state === 'open') Object.assign(focus, { state: 'working', mine: true });
    } else {
      status = runResult(run.status).report;
      if (run.status === 'submitted') {
        const prefix = 'https://github.com/' + snapshot.repo + '/pull/';
        const number = run.pullRequest?.startsWith(prefix) ? Number(run.pullRequest.slice(prefix.length)) : null;
        if (positive(number)) focusPr = number;
        stage = 4;
        status = 'Local checks passed. Submitted for review.';
        if (!github?.closed && !github?.merged && focus.state !== 'done' && (!focus.pr || focus.pr === focusPr)) {
          Object.assign(focus, { state: 'review', mine: true, pr: focusPr });
        }
      }
    }
  }
  if (focusPr && github?.reason) status = github.reason;
  else if (!run && focus?.state === 'done' && !focusPr) status = 'Merged';
  else if (!run && focusPr) status = 'In review';
  const merged = tasks.filter(t => t.state === 'done');
  const mine = merged.filter(t => t.mine).length;
  const m = snapshot.milestone;
  const text = [
    `${snapshot.name} · ${merged.length} of ${tasks.length} task${tasks.length === 1 ? '' : 's'} merged · ${mine} yours`,
    focus && [focus.title, status || ({ review: 'In review', working: 'In progress', open: 'Open', other: 'Unavailable' })[focus.state], focusPr && snapshot.repo && `https://github.com/${snapshot.repo}/pull/${focusPr}`].filter(Boolean).join(' · '),
    m && `${m.title} · ${m.percent}% ready` + (m.estimate ? ' · estimated ' + m.estimate : ''),
  ].filter(Boolean).join('\n');
  return { ...snapshot, tasks, focus: focus?.ref, focusPr, status, stage, running: Boolean(run?.running), submitted: run?.status === 'submitted', mine, text };
}
