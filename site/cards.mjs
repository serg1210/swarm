// Live state for the project page: one project refreshed from a snapshot, the task preview and
// the task a visitor's quota would take. site/project-list.mjs renders the rows and tabs. Plain
// JavaScript with no imports, so the page and Node's tests load the same file.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

const LABEL = { u: 'Availability unknown', q: 'Claimed · no recent signal', m: 'Done', r: 'Open PR', w: 'Working', o: 'Open' };
const stateOf = (task) => Object.hasOwn(LABEL, task.state) ? task.state : 'o';

// Match the CLI's reviewTarget on public snapshots. Never infer an agreement from the PR author.
function hasTarget(task) {
  const { reviewer, reviewHours } = task;
  return Object.hasOwn(task, 'reviewer') && Object.hasOwn(task, 'reviewHours') &&
    typeof reviewer === 'string' && reviewer.length <= 39 && /^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/.test(reviewer) &&
    (reviewHours === 24 || reviewHours === 48);
}

export function responseTarget(task) {
  return hasTarget(task) ? `@${task.reviewer} aims to respond within ${task.reviewHours} hours of PR creation.` : '';
}

// GitHub supplies UTC timestamps. Reject dates that Date.parse would silently roll forward.
function checkWindow(task, created, now) {
  if (!hasTarget(task) || typeof created !== 'string' ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(created)) return false;
  const opened = Date.parse(created);
  return Number.isFinite(opened) && new Date(opened).toISOString().startsWith(created.slice(0, 19)) &&
    now - opened >= task.reviewHours * 3_600_000;
}

function pullDetails(task) {
  const { pr } = task;
  const check = task.state === 'r' && task.checkPR && hasTarget(task);
  let link = `${check ? 'Check PR ' : ''}#${esc(pr.n)}`;
  try {
    if (new URL(pr.url).protocol === 'https:') link = `<a href="${esc(pr.url)}">${link}</a>`;
  } catch { /* Keep the number even when the snapshot has no usable URL. */ }
  const note = check ? `<span class="review-note">@${esc(task.reviewer)} · ${task.reviewHours}h response target</span>` : '';
  return `${link} by ${esc(pr.who)}${note}`;
}

/** Content for the single task preview shared by every progress strip. */
export function pieceTip(task) {
  const state = stateOf(task);
  const size = task.size === 'S' ? 'small' : task.size === 'L' ? 'large' : 'medium';
  const label = state === 'm' && task.pr ? 'Merged' : state === 'm' && task.deliveredBy === 'maintainer'
    ? 'Done by maintainer' : state === 'r' && task.pr?.draft ? 'Draft PR' : LABEL[state];
  const target = task.state === 'o' && responseTarget(task);
  const who = task.pr ? pullDetails(task)
    : task.claim ? `Claimed by ${esc(task.claim.who)}`
    : task.receipt?.handle ? `By ${esc(task.receipt.handle)}` : '';
  return `<div class="tip-meta"><i aria-hidden="true" class="piece ${state}"></i><b>${label}</b> · ${size}</div>
    <strong id="piece-title">${esc(task.title)}</strong>
    ${task.outcome ? `<p>${esc(task.outcome)}</p>` : ''}
    ${target ? `<p>${esc(target)}</p>` : ''}
    ${who ? `<div class="tip-who">${who}</div>` : ''}
    ${task.state === 'o' ? `<button type="button" data-task="${esc(task.ref)}">Work on this</button>` : ''}`;
}

function remainingTask({ ref, size, state, pr, claim }) {
  if (state === 'r') return { ref, size, state: 'review', since: pr?.created };
  if (state === 'w' || state === 'q') return { ref, size, state: 'working', since: claim?.t };
  return { ref, size, state: 'open' };
}

/**
 * Refresh an entire project from one snapshot and one reading of the clock. The page passes
 * the same forecast function the CLI uses. History is per task, even on older snapshots that
 * only carried the most recent receipts for the whole board.
 */
export function liveProject(p, { forecast, now, receipts = new Map(), pulls = [], working = new Map(), live = true, prsFresh = live }) {
  // A file can land on main before swarm-sync has published the issue used for claims.
  const logsKnown = !p.tasks.some(t => t.state === 'open' && t.published === null);
  const snapshot = Array.isArray(p.history) ? p.history : [...receipts.values()].map((r) => ({ ref: r.task, mergedAt: r.ts }));
  const history = new Map();
  for (const event of snapshot) {
    if (typeof event?.ref !== 'string' || !event.ref.startsWith(p.id + '/')) continue;
    const time = Date.parse(event.mergedAt);
    if (!Number.isFinite(time) || time > now) continue;
    const prior = history.get(event.ref);
    if (!prior || time < Date.parse(prior.mergedAt)) history.set(event.ref, event);
  }

  const tasks = p.tasks.filter((t) => t.state === 'open' || t.state === 'done').map((t) => {
    const mine = pulls.filter((x) => x.ref === t.ref);
    const merged = mine.filter((x) => Date.parse(x.merged) <= now).sort((a, b) => Date.parse(a.merged) - Date.parse(b.merged))[0];
    const open = !prsFresh ? undefined : mine.find((x) => !x.merged && !x.closed && (!x.created || Date.parse(x.created) <= now));
    const claim = working.get(t.ref);
    const receipt = history.get(t.ref);
    // A confirmed merge can be later than the signed receipt. Replace that time, never add a
    // second completion. Only a pull matching a known project task contributes to the rate.
    if (merged || receipt) history.set(t.ref, { ...receipt, ref: t.ref, size: t.size ?? receipt?.size, mergedAt: merged?.merged ?? receipt.mergedAt });
    // The manifest says a task exists. Only current claims and PRs can establish availability.
    const state = t.state === 'done' || merged || receipt ? 'm' : open ? 'r' : claim?.quiet ? 'q' : claim ? 'w' : live && logsKnown && t.published !== false ? 'o' : 'u';
    // Age is a reason to check this PR, never evidence that a reviewer has not replied.
    const checkPR = state === 'r' && checkWindow(t, open.created, now);
    return { ...t, state, checkPR, pr: state === 'm' ? merged : open, claim: state === 'w' || state === 'q' ? claim : null, receipt: receipts.get(t.ref) };
  });
  const count = (s) => tasks.filter((t) => t.state === s).length;
  const completed = [...history.values()];
  const estimate = (remaining) => forecast({ now, history: completed, tasks: remaining.map(remainingTask) });

  // Progress belongs to this version alone. Time includes the outstanding work ahead of it.
  const byRef = new Map(tasks.map((t) => [t.ref, t]));
  const ahead = new Map();
  const weight = (items) => items.reduce((sum, t) => sum + (t.size === 'S' ? 1 : t.size === 'L' ? 3 : 2), 0);
  const milestones = (p.milestones || []).map((ms) => {
    const list = ms.tasks.map((t) => byRef.get(t.ref) || { ...t, state: t.state === 'done' ? 'm' : t.state === 'open' && live && logsKnown && t.published !== false ? 'o' : 'u' });
    for (const t of list) if (t.state !== 'm') ahead.set(t.ref, t);
    const done = list.filter((t) => t.state === 'm');
    const complete = list.length > 0 && done.length === list.length;
    return {
      ...ms, tasks: list, done: done.length, total: list.length, complete,
      review: list.filter((t) => t.state === 'r').length, working: list.filter((t) => t.state === 'w').length,
      percent: list.length ? Math.floor(weight(done) / weight(list) * 100) : 0,
      forecast: estimate(complete ? [] : [...ahead.values()]),
    };
  });
  const current = milestones.find((ms) => !ms.complete) || null;
  const remaining = tasks.filter((t) => t.state !== 'm');
  const scoped = new Set(milestones.flatMap((ms) => ms.tasks.map((t) => t.ref)));
  const backlog = p.tasks.filter((t) => !scoped.has(t.ref) && t.state !== 'done' && !history.has(t.ref)).length;
  return {
    tasks, availabilityKnown: live && logsKnown, merged: count('m'), review: count('r'), working: count('w'), open: count('o'),
    milestones, current, backlog, forecast: estimate(remaining),
  };
}

export const forecastText = (f) => (f?.likely == null ? 'no pace yet' : f.likely <= 0 ? 'shipped' : `likely ${f.likelyText}`);

/** The open task a visitor's quota would take: from the next version first. */
function nextTask(p) {
  const tasks = p.tasks || [];
  const ref = p.current?.tasks?.find((t) => t.state === 'o')?.ref;
  return (ref && tasks.find((t) => t.ref === ref && t.state === 'o')) || tasks.find((t) => t.state === 'o') || null;
}

/** A picked task may have closed since the last refresh. Never silently substitute another. */
export function selectedTask(p, pickedRef) {
  if (!pickedRef) return nextTask(p);
  if (typeof pickedRef !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*\/[a-z0-9][a-z0-9-]*$/.test(pickedRef) || !pickedRef.startsWith(p.id + '/')) return null;
  return p.tasks?.find((t) => t.ref === pickedRef && t.state === 'o') || null;
}
