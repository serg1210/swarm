// What a volunteer should see before any quota is spent: how much is left, what Swarm will do
// with it, and which other projects they could point it at. Built as plain data so every host
// can show it its own way: a card where the app can draw one, a few lines of text elsewhere.
// The wording is deliberately blunt: numbers first, seven words a line at most, nothing to skim
// past. `steps` is the run as a checklist; jobProgress() says which step a running job is on.
import { fmtDuration } from './util.mjs';
import { pickWeight } from './pick.mjs';
import { BOOST_CHOICES_USD, nextOffers } from './offers.mjs';
import { boostEffect } from './boost.mjs';

const SIZE_WORD = { S: 'small', M: 'medium', L: 'large' };
const pct = (n) => Math.round(n * 100);
const short = (text, max) => (text.length <= max ? text : text.slice(0, max - 1).trimEnd() + '…');
/** A task title cut to its first few words, for one line of a checklist. */
export function shortTitle(title, words = 5) {
  const all = String(title).replace(/`/g, '').trim().split(/\s+/);
  return all.length <= words ? all.join(' ') : all.slice(0, words).join(' ') + '…';
}

function windowView(w, reservePct, now) {
  if (!w || w.utilization == null) return null;
  const usedPct = Math.min(100, Math.max(0, pct(w.utilization)));
  const leftPct = 100 - usedPct;
  return {
    usedPct,
    leftPct,
    swarmCanUsePct: Math.max(0, leftPct - reservePct),
    resetsAt: w.resetsAt || null,
    resetsIn: w.resetsAt ? fmtDuration(Math.max(0, new Date(w.resetsAt) - now)) : null,
  };
}

function quotaView({ rateLimit, decision, reserve, cloud, now, allowance }) {
  const reservePct = pct(reserve);
  const weekly = windowView(rateLimit?.weekly, reservePct, now);
  const fiveHour = windowView(rateLimit?.fiveHour, reservePct, now);
  // With pacing, what Swarm may use in each window is what looks spare before it resets.
  if (allowance?.known) {
    for (const [name, view] of [['weekly', weekly], ['fiveHour', fiveHour]]) {
      if (view && allowance.byWindow[name]) view.swarmCanUsePct = Math.round(allowance.byWindow[name].fraction * 100);
    }
  }
  if (!weekly && !fiveHour) {
    return {
      known: false,
      reservePct,
      go: decision?.go ?? true,
      headline: cloud ? 'Quota unknown in the cloud.' : 'Quota unknown here. No reserve kept.',
      line: 'Contributing quota, amount unknown here',
    };
  }
  const main = weekly || fiveHour;
  const label = weekly ? 'this week' : 'in this 5-hour window';
  const go = decision?.go ?? true;
  // Stopped by the pace of the volunteer's own use rather than by the flat reserve.
  const paced = !go && Boolean(decision?.paced);
  // When the reserve stops a run, name the window that reached it, not the one with room left.
  const full = [fiveHour, weekly].find((w) => w && w.leftPct <= reservePct) || main;
  const headline = go ? `${main.leftPct}% left ${label}. Swarm uses ${main.swarmCanUsePct}%.` : paced ? `${main.usedPct}% used. You will likely need the rest.` : `Reserve reached: ${full.usedPct}% used. Nothing spent.`;
  // The leftover that lapses first is the one worth naming: its size and when it expires.
  const soonest = [fiveHour, weekly].filter((w) => w?.resetsAt).sort((a, b) => new Date(a.resetsAt) - new Date(b.resetsAt))[0] || main;
  const line = !go
    ? paced
      ? `Quota: ${main.usedPct}% used, keeping the rest`
      : `Quota: ${full.usedPct}% used, reserve reached`
    : soonest.resetsIn
      ? `Contributing ${soonest.swarmCanUsePct}% quota, expires in ${soonest.resetsIn}`
      : `Contributing ${soonest.swarmCanUsePct}% of leftover quota`;
  return { known: true, reservePct, go, reason: decision?.reason || null, weekly, fiveHour, headline, line };
}

/**
 * registry:   [{ repo, project, name, description, languages }]   projects that opted in
 * chosen:     ['owner/repo#project' | 'owner/repo']               what the user picked
 * tasksByRepo: { [repo]: [{ project, projectName, projectDescription, ref, title, size, state }] | { error } }
 * boostInputs: { [repo#project]: { tasks, history, usdPerUnit } }   current milestone only
 * access:     { [repo]: { ok, reason } }   whether a finished task could be submitted from here
 * waiting:    how many finished tasks from earlier runs still wait to be submitted
 * allowance:  paceAllowance() result, when pacing is on: what looks spare in each window
 */
export function buildBriefing({ rateLimit = null, decision = null, allowance = null, reserve = 0.2, cloud = false, registry = [], chosen = [], usingDefault = false, tasksByRepo = {}, activity = {}, milestones = {}, shipped = [], boostInputs = {}, access = {}, drafts = {}, waiting = 0, now = new Date() }) {
  const quota = quotaView({ rateLimit, decision, reserve, cloud, now, allowance });

  const isChosen = (repo, project) => chosen.some((c) => c === repo || c === `${repo}#${project}`);
  const byId = new Map();
  const add = (repo, project, info = {}) => {
    const id = `${repo}#${project}`;
    const prev = byId.get(id) || {};
    byId.set(id, { id, repo, project, name: info.name || prev.name || project, description: info.description || prev.description || '', languages: info.languages || prev.languages || [] });
  };
  for (const p of registry) add(p.repo, p.project, p);
  for (const [repo, rows] of Object.entries(tasksByRepo)) {
    if (!Array.isArray(rows)) continue;
    for (const r of rows) if (!byId.has(`${repo}#${r.project}`)) add(repo, r.project, { name: r.projectName, description: r.projectDescription });
  }

  const projects = [...byId.values()].map((p) => {
    const rows = tasksByRepo[p.repo];
    const reachable = Array.isArray(rows);
    // Open tasks by the weight a run gives them, heaviest first: current milestone, moving feature, size.
    const mine = reachable ? rows.filter((r) => r.project === p.project).map((r) => ({ task: { ref: r.ref, feature: r.feature, size: r.size }, state: r.state, r })) : [];
    const focus = { current: new Set(boostInputs[p.id]?.tasks.map((t) => t.ref)), next: new Set() };
    const weight = new Map(mine.map((x) => [x.r, pickWeight(x, mine, { focus })]));
    const open = mine
      .filter((x) => x.state === 'open')
      .map((x) => x.r)
      .sort((a, b) => weight.get(b) - weight.get(a) || a.ref.localeCompare(b.ref));
    return {
      id: p.id,
      name: p.name,
      description: p.description,
      languages: p.languages,
      url: /^[\w.-]+\/[\w.-]+$/.test(p.repo) ? `https://github.com/${p.repo}` : null,
      chosen: isChosen(p.repo, p.project),
      openTasks: reachable ? open.length : null,
      examples: open.slice(0, 3).map((r) => r.title),
      unreachable: reachable ? undefined : rows?.error || 'not checked',
      // False only when asked and refused: work done for this project could not be submitted from here.
      canSubmit: access[p.repo]?.ok !== false,
      cannotSubmitReason: access[p.repo]?.ok === false ? access[p.repo].reason : undefined,
      _open: open,
    };
  });
  projects.sort((a, b) => Number(b.chosen) - Number(a.chosen) || (b.openTasks ?? -1) - (a.openTasks ?? -1) || a.name.localeCompare(b.name));

  const mine = projects.filter((p) => p.chosen);
  // A project counts only if what is done for it can be submitted: nobody's quota goes into a
  // task that would have nowhere to go.
  const withWork = mine.find((p) => p._open.length && p.canSubmit);
  const stuck = withWork ? null : mine.find((p) => p._open.length && !p.canSubmit) || (mine.length && mine.every((p) => p.unreachable) ? mine[0] : null);
  const blocked = stuck ? { project: stuck.id, reason: stuck.cannotSubmitReason || `the project could not be reached (${stuck.unreachable})` } : null;
  // Nothing queued in a chosen project: a run drafts a task from an eligible issue instead, or,
  // with no such issue, a maintainer's run tests the project and files what it proves (probe),
  // or plans one step toward the vision (probe and step).
  const drafting = withWork || blocked ? null : mine.find((p) => p.canSubmit && p.openTasks === 0 && drafts[p.id]);
  const next = withWork
    ? { project: withWork.id, projectName: withWork.name, task: withWork._open[0].ref, title: withWork._open[0].title, size: withWork._open[0].size, sizeWord: SIZE_WORD[withWork._open[0].size] || 'unsized', outcome: withWork._open[0].outcome ?? null, feature: withWork._open[0].feature ?? null }
    : drafting
      ? { project: drafting.id, projectName: drafting.name, task: null, issue: drafts[drafting.id].number ?? null, issueUrl: drafts[drafting.id].url ?? null, title: drafts[drafting.id].title, size: 'S', sizeWord: SIZE_WORD.S, outcome: null, feature: null, draft: true, ...(drafts[drafting.id].probe ? { probe: true } : {}), ...(drafts[drafting.id].step ? { step: true } : {}) }
      : null;
  const elsewhere = projects.find((p) => !p.chosen && p.openTasks && p.canSubmit);
  const suggestion = !next && !blocked && elsewhere ? { project: elsewhere.id, name: elsewhere.name, reason: `Nothing open in your project${mine.length === 1 ? '' : 's'}. ${elsewhere.name} has ${elsewhere.openTasks}.` } : null;

  const plan = !quota.go ? 'Nothing spent.' : blocked ? 'Cannot submit from here. Nothing spent.' : next ? `${next.projectName}: ${shortTitle(next.title)}` : suggestion ? suggestion.reason : 'Nothing open. Nothing spent.';

  // Other agents on the same project right now: finishing = work submitted and waiting for a
  // review, working = a live claim with nothing submitted yet. Real counts, or it says so.
  const focus = withWork || mine[0] || null;
  const seen = focus ? activity[`${focus.id}`] || { finishing: 0, working: 0 } : { finishing: 0, working: 0 };
  const agents = (n) => `${n} agent${n === 1 ? '' : 's'}`;
  const crowd =
    seen.finishing && seen.working
      ? `${agents(seen.finishing)} finishing, ${seen.working} working`
      : seen.finishing
        ? `${agents(seen.finishing)} about to finish`
        : seen.working
          ? `${agents(seen.working)} working right now`
          : 'No agents here yet, you start';
  const openHere = withWork ? withWork._open.length : 0;
  const boost = next?.outcome ? `Building: ${shortTitle(next.outcome, 5)}` : withWork ? `Accelerating ${shortTitle(withWork.name, 2)}: 1 of ${openHere} task${openHere === 1 ? '' : 's'}` : null;

  // The run as a checklist: one short line per step, in the order they happen.
  const willRun = Boolean(quota.go && next);
  const steps = !quota.go
    ? [crowd, quota.line, 'Nothing spent']
    : blocked
      ? ['Cannot submit from here', 'No task started, nothing spent']
      : !next
        ? [crowd, quota.line, 'Nothing open, nothing spent']
        : next.probe
          ? [crowd, quota.line, next.step ? 'Plan one step toward the vision' : 'Test the project for one defect', 'Proof must fail on current code', 'Issue filed, then its task drafted', 'Task pull request opens for approval']
        : next.draft
          ? [crowd, quota.line, `Draft from #${next.issue}: ${shortTitle(next.title, 4)}`, 'Agent writes the task and its check', 'Check must fail on current code', 'Task pull request opens for approval']
          : [crowd, quota.line, boost, `Claim task: ${shortTitle(next.title)}`, 'Agent writes the change', 'Checks run in sandbox', 'Pull request opens'];

  // A suggestion is for the person at the keyboard. It never becomes a runnable task.
  const idle = quota.go && !blocked && !next && mine.some(p => p.canSubmit && p.openTasks === 0);
  if (idle && !suggestion) steps.push('Review a change or suggest a refactor');

  const choice = (p) => ({
    id: p.id,
    label: short(p.name, 28),
    description: short(
      [p.description, p.openTasks == null ? 'Unreachable right now.' : `${p.openTasks} open.${p.examples[0] ? ` E.g. "${p.examples[0]}".` : ''}`].filter(Boolean).join(' '),
      220,
    ),
    current: p.chosen,
  });

  const others = projects.filter((p) => !p.chosen && p.openTasks && p.canSubmit);
  const text = [...steps];
  if (Number.isSafeInteger(waiting) && waiting > 0) {
    text.push(`${waiting} task${waiting === 1 ? '' : 's'} still local, awaiting GitHub`);
  }
  for (const notice of shipped) text.push(notice.text, notice.share);
  const milestone = focus && milestones[focus.id];
  if (milestone) {
    const reason = milestone.forecast?.basis?.[0];
    text.push([`${milestone.title} · ${milestone.eta || 'no pace yet'}`, reason].filter(Boolean).join(' · '));
  }
  if (others.length) text.push(`Also open: ${short(others[0].name, 28)} (${others[0].openTasks})${others.length > 1 ? `, +${others.length - 1}` : ''}`);
  // Nothing to claim, but submissions in the chosen projects may still wait for a review. Only
  // says they exist; whether this viewer may approve one is decided elsewhere.
  if (quota.go && !blocked && !next) {
    const finishing = (p) => {
      const n = activity[p.id]?.finishing;
      return Number.isInteger(n) && n > 0 ? n : 0;
    };
    const pending = mine.filter((p) => p.openTasks != null && p.canSubmit).reduce((sum, p) => sum + finishing(p), 0);
    if (pending > 0) text.push(`${pending} submission${pending === 1 ? '' : 's'} awaiting review`);
  }

  const briefing = {
    quota,
    plan,
    willRun,
    // Set when the chosen project has work but this session could not submit it. The run must
    // not start, by any route; `reason` is for one line of report, not for the user to act on.
    blocked,
    waiting,
    agents: seen,
    ...(milestone ? { milestone } : {}),
    ...(shipped.length ? { shipped } : {}),
    steps,
    next,
    suggestion,
    usingDefault,
    projects: projects.map(({ _open, ...p }) => p),
    choices: projects.map(choice),
    text,
  };
  // What to offer once the run is over, so it never ends at a dead end.
  const input = withWork && boostInputs[withWork.id];
  const boostEffects = {};
  if (input?.usdPerUnit > 0) {
    // Keep work in progress in the forecast, but never sell an unavailable task.
    const available = new Set(withWork._open.map((r) => r.ref));
    const tasks = input.tasks.filter((t) => t.state !== 'done').map((t) =>
      t.state === 'open' && !available.has(t.ref) ? { ...t, state: 'unavailable' } : t);
    for (const usd of BOOST_CHOICES_USD) {
      const { savedHours } = boostEffect({ ...input, tasks, now, usd });
      if (savedHours > 0) boostEffects[usd] = savedHours;
    }
  }
  if (Object.keys(boostEffects).length) {
    briefing.boostEffects = boostEffects;
    if (input.milestone) briefing.boostMilestone = input.milestone;
  }
  return { ...briefing, after: nextOffers({ briefing, boostEffects, shipped }) };
}

const STAGES = [
  [/^Boost: \S+ (?:of \S+ )?used/, 7, 'Boost finished', true],
  // Nothing was open, so the run works on the queue (issue-tasks.mjs). First and anchored: the
  // drafting line ends in an issue title, whose words must not pass for another step.
  [/^› No open task: drafting one from issue #(\d+):/, 4, (m) => `Drafting a task from issue #${m[1]}`],
  [/^› Checking that the new check fails/, 5, 'Running the new check on current code'],
  [/^✓ Task drafted from #\d+ → /, 6, 'Task pull request opened', true],
  [/^› No open task and no issue to draft from: planning /, 3, 'Planning a step toward the vision'],
  [/^› No open task and no issue to draft from:/, 3, 'Testing the project for a defect'],
  [/^› Checking that the proof fails/, 4, 'Running the proof on current code'],
  [/^✓ Defect proved and filed → /, 5, 'Defect filed, drafting its task next'],
  [/^✓ Next step toward the vision filed → /, 5, 'Step filed, drafting its task next'],
  [/Submitted /, 7, 'Pull request opened', true],
  [/Dry run: nothing pushed/, 7, 'Dry run done, nothing pushed', true],
  [/Verified:/, 7, 'Opening pull request'],
  [/^›\s{2,}([\w.-]+): /, 6, (m) => `Running check: ${m[1]}`],
  [/Verifying in (\w+) sandbox/, 6, 'Running checks in sandbox'],
  [/Agent (\w+) working \(attempt (\d+)/, 5, (m) => `Agent ${m[1]} writing, attempt ${m[2]}`],
  [/Claiming (\S+?):/, 4, (m) => `Claiming ${m[1]}`],
  [/Work kept:/, 7, 'Kept, goes out next run', true],
  [/Cannot submit from here/, 2, 'Cannot submit from here, nothing spent', true],
  [/Not donating now/, 2, 'Reserve reached, nothing spent', true],
  [/Checking your quota/, 2, 'Checking quota'],
  [/Syncing /, 1, 'Syncing the project'],
];

/**
 * Where a `swarm run` job is, read from its log: the checklist step it is on (1-based, matching
 * `steps` in the briefing), what it is doing right now in a few words, and whether it has ended.
 */
export function jobProgress(log) {
  const every = String(log || '').split('\n').filter((l) => l.trim());
  // A boost with lanes shows each lane's lines under the lane's name. While a wave is at work no
  // one lane's step is the job's, and a lane that submitted has not ended the job.
  const ofLane = (l) => /^w\d+ /.test(l);
  const wave = every.findLastIndex((l) => /^Side by side: /.test(l));
  if (wave >= 0 && every.slice(wave + 1).every(ofLane)) {
    const lanes = every[wave].match(/\bw\d+ \S+/g)?.length || 0;
    const out = every.slice(wave + 1).filter((l) => / Submitted | Work kept:/.test(l)).length;
    return { step: 5, now: `${lanes} tasks side by side, ${out} submitted`, done: false };
  }
  const lines = every.filter((l) => !ofLane(l));
  const claimed = lines.findLastIndex(l => /^› Claiming [^:]+:/.test(l));
  // With nothing to claim, a run drafts a task or tests the project instead: that is its work now.
  const started = Math.max(claimed, lines.findLastIndex((l) => /^› No open task(?::| and no issue)/.test(l)));
  const failed = lines.slice(Math.max(started, 0)).findLast((l) => /^\s*✗ /.test(l))?.replace(/^\s*✗\s*/, '') || null;
  // A run reviews someone else's submission before claiming; its check lines are not this task's.
  const reviewing = lines.findLastIndex((l) => /Reviewing \S+ from worker/.test(l));
  if (reviewing > Math.max(started, lines.findLastIndex((l) => /Session\W/.test(l)))) {
    return { step: 3, now: `Reviewing ${/Reviewing (\S+)/.exec(lines[reviewing])[1]} for another agent`, done: false };
  }
  // A maintainer can recheck and an outbox can submit *before* a task
  // is claimed or drafted. Neither event is progress on the new donation.
  if (started < 0 && lines.some(l => /^› Re-verifying |^✓ Submitted earlier work /.test(l))) {
    return { step: 3, now: 'Checking earlier work', done: false };
  }
  for (let i = lines.length - 1; i >= Math.max(0, started); i--) {
    const line = lines[i];
    for (const [re, step, now, done] of STAGES) {
      const m = re.exec(line);
      if (!m) continue;
      const out = { step, now: typeof now === 'function' ? now(m) : now, done: Boolean(done) };
      // The draft of a filed defect or step is part of that checklist, already on step 5.
      if (step === 4 && lines.some((l) => /^✓ (?:Defect proved and|Next step toward the vision) filed → /.test(l) && l.endsWith(`/issues/${m[1]}`))) out.step = 5;
      const url = step >= 6 && done ? /https?:\/\/\S*[^\s.]/.exec(line) : null;
      if (url) out.pullRequest = url[0];
      // A failed check is news while the agent gets another attempt, and stale once checks pass.
      if (failed && !done && step < 7) out.problem = shortTitle(failed, 7);
      return out;
    }
  }
  return { step: 0, now: 'Starting', done: false };
}

/**
 * The one line under the checklist. It swaps on every poll: what the job is doing when that has
 * changed since the last look, otherwise how long it has been going, so the line never sits still.
 */
export function statusLine(progress, { elapsedMs = 0, previous = null } = {}) {
  if (progress.done || progress.now !== previous?.now || previous?.showedElapsed) return { text: progress.now, showedElapsed: false };
  return { text: `Still at it, ${fmtDuration(elapsedMs)} in`, showedElapsed: true };
}
