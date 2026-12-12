// The project page in layers: one summary card per project, and the project's details as closed
// sections you open one by one. Plain JavaScript with no imports, so the page and Node's tests
// load the same file.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const usd = (n) => '$' + (n || 0).toFixed(2);
const ago = (iso) => {
  const s = Math.max(0, (Date.now() - new Date(iso)) / 1000);
  return s < 60 ? 'just now' : s < 3600 ? Math.floor(s / 60) + 'm ago' : s < 86400 ? Math.floor(s / 3600) + 'h ago' : Math.floor(s / 86400) + 'd ago';
};
/** One line of plain text, cut at a word so a summary never wraps into a paragraph. */
const clip = (s, max = 78) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  return (cut.lastIndexOf(' ') > max / 2 ? cut.slice(0, cut.lastIndexOf(' ')) : cut).replace(/[,:;]$/, '') + '…';
};

const ORDER = { q: 1, w: 0, r: 1, o: 2, m: 3 };
const LABEL = { q: 'Claimed · no recent signal', m: 'Merged', r: 'In review', w: 'Working', o: 'Open' };
const SHORT = 8;

const stateOf = (task) => Object.hasOwn(LABEL, task.state) ? task.state : 'o';
const square = (t, next = false) => {
  const state = stateOf(t);
  return `<i class="${state}${next ? ' v' : ''}" data-ref="${esc(t.ref)}" role="button" tabindex="0" aria-label="${esc(t.title)}, ${LABEL[state]}" aria-haspopup="dialog" aria-expanded="false" aria-controls="task-tip" aria-describedby="piece-help"></i>`;
};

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

function pullDetails(task, { inList = false } = {}) {
  const { pr } = task;
  const check = task.state === 'r' && task.checkPR && hasTarget(task);
  // The list restores keyboard focus by id after a refresh. The map has its own focus handling.
  const id = inList ? ` id="task-pr-${esc(pr.n)}"` : '';
  let link = `${check ? 'Check PR ' : ''}#${esc(pr.n)}`;
  try {
    if (new URL(pr.url).protocol === 'https:') link = `<a${id} href="${esc(pr.url)}">${link}</a>`;
  } catch { /* Keep the number even when the snapshot has no usable URL. */ }
  const note = check ? `<span class="review-note">@${esc(task.reviewer)} · ${task.reviewHours}h response target</span>` : '';
  return `${link}${inList ? ' ' : ' by '}${esc(pr.who)}${note}`;
}

/** Content for the single task preview shared by both maps. */
export function pieceTip(task) {
  const state = stateOf(task);
  const size = task.size === 'S' ? 'small' : task.size === 'L' ? 'large' : 'medium';
  const target = task.state === 'o' && responseTarget(task);
  const who = task.pr ? pullDetails(task)
    : task.claim ? `Claimed by ${esc(task.claim.who)}`
    : task.receipt?.handle ? `By ${esc(task.receipt.handle)}` : '';
  return `<div class="tip-meta"><i aria-hidden="true" class="piece ${state}"></i><b>${LABEL[state]}</b> · ${size}</div>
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
export function liveProject(p, { forecast, now, receipts = new Map(), pulls = [], working = new Map() }) {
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
    const open = mine.find((x) => !x.merged && !x.closed && (!x.created || Date.parse(x.created) <= now));
    const claim = working.get(t.ref);
    const receipt = history.get(t.ref);
    // A confirmed merge can be later than the signed receipt. Replace that time, never add a
    // second completion. Only a pull matching a known project task contributes to the rate.
    // The author comes from the pull request or the signed receipt, when either has one.
    const who = merged?.who || receipt?.who || receipts.get(t.ref)?.handle;
    if (merged || receipt) history.set(t.ref, { ...receipt, ref: t.ref, size: t.size ?? receipt?.size, mergedAt: merged?.merged ?? receipt.mergedAt, ...(who ? { who } : {}) });
    const state = t.state === 'done' || merged || receipt ? 'm' : open ? 'r' : claim?.quiet ? 'q' : claim ? 'w' : 'o';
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
    const list = ms.tasks.map((t) => byRef.get(t.ref) || { ...t, state: t.state === 'done' ? 'm' : 'o' });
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
    tasks, merged: count('m'), review: count('r'), working: count('w'), open: count('o'),
    milestones, current, backlog, forecast: estimate(remaining), merges: completed,
  };
}

export const forecastText = (f) => (f?.likely == null ? 'no pace yet' : f.likely <= 0 ? 'shipped' : `likely ${f.likelyText}`);
const timing = (f) => esc(forecastText(f)) + (f?.likely > 0 && f.conservativeText ? ` <span class="c-sure">· 85% ${esc(f.conservativeText)}</span>` : '');
const reason = (f) => f?.basis?.[0] ? `<span class="basis">${esc(f.basis[0])}</span>` : '';

/** One segment per task: merged, in review, being worked on, open. */
export function pieces(list) {
  const sorted = [...list].sort((a, b) => 'mrwqo'.indexOf(a.state) - 'mrwqo'.indexOf(b.state));
  const n = (s) => list.filter((t) => t.state === s).length;
  const title = `${n('m')} merged, ${n('r')} in review, ${n('w')} being worked on, ${n('q') ? n('q') + ' claimed without a signal, ' : ''}${n('o')} open`;
  return `<span class="pieces" role="group" aria-label="${title}">${sorted.map((t) => square(t)).join('')}</span>`;
}

/**
 * The project as a torrent's piece map: one piece per task, merged first, the next version's
 * pieces underlined. It fills in as agents finish work, wherever they are.
 */
export function swarmMap(tasks, nextRefs = new Set(), sessions = []) {
  const key = (t) => 'mrwqo'.indexOf(t.state) * 2 + (nextRefs.has(t.ref) ? 0 : 1);
  const sorted = [...tasks].sort((a, b) => key(a) - key(b));
  const n = (s) => tasks.filter((t) => t.state === s).length;
  const pct = tasks.length ? Math.round((n('m') / tasks.length) * 100) : 0;
  const title = `${n('m')} merged, ${n('r')} in review, ${n('w')} being worked on, ${n('q') ? n('q') + ' claimed without a signal, ' : ''}${n('o')} open`;
  // A live session gets a separate link beside the tasks, with no data-ref.
  // Task picking, milestone totals and the release percentage stay unchanged.
  const signals = sessions.map(e => {
    const label = esc(e.who + ' · ' + e.status + ' · session ' + e.key.slice(-5));
    return `<a class="signal w" href="https://github.com/serg1210/swarm/issues/120#issuecomment-${esc(e.key)}" title="${label}" aria-label="${label}"></a>`;
  }).join('');
  const parts = [
    `<span><b>${n('m')}</b> of ${plural(tasks.length, 'task')} merged</span>`,
    n('r') ? `<span><i class="piece r"></i>${n('r')} in review</span>` : '',
    n('w') ? `<span><i class="piece w"></i>${n('w')} being worked on</span>` : '',
    n('q') ? `<span><i class="piece q"></i>${n('q')} claimed without a signal</span>` : '',
    n('o') ? `<span><i class="piece o"></i>${n('o')} open</span>` : '',
    sessions.length ? `<span><i class="piece w"></i>${plural(sessions.length, 'agent')} outside the queue</span>` : '',
    nextRefs.size ? '<span><i class="piece v"></i>next version</span>' : '',
  ].join('');
  return `<span class="map"><span class="pieces big" role="group" aria-label="${title}">${sorted.map((t) => square(t, nextRefs.has(t.ref))).join('')}${signals}</span><b class="map-pct num">${pct}%</b></span>
    <span class="ms-legend map-legend num">${parts}</span>`;
}

const legend = (x, where = '') =>
  `<span class="ms-legend num"><span><i class="piece m"></i>${x.done} of ${plural(x.total, 'task')} merged${where}</span>${x.review ? `<span><i class="piece r"></i>${x.review} in review</span>` : ''}${x.working ? `<span><i class="piece w"></i>${x.working} being worked on</span>` : ''}</span>`;

/** The open task a visitor's quota would take: from the next version first. */
export function nextTask(p) {
  const tasks = p.tasks || [];
  const ref = p.current?.tasks?.find((t) => t.state === 'o')?.ref;
  return (ref && tasks.find((t) => t.ref === ref)) || tasks.find((t) => t.state === 'o') || null;
}

/** A picked task may have closed since the last refresh. Never silently substitute another. */
export function selectedTask(p, pickedRef) {
  if (!pickedRef) return nextTask(p);
  if (typeof pickedRef !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*\/[a-z0-9][a-z0-9-]*$/.test(pickedRef) || !pickedRef.startsWith(p.id + '/')) return null;
  return p.tasks?.find((t) => t.ref === pickedRef && t.state === 'o') || null;
}

/**
 * One line per working agent inside a card, whatever version its task is in, so the card moves
 * whenever any agent on the project takes a step. live: `liveFeed` entries for this project.
 */
function liveLines(p, live) {
  if (!live?.length) return '';
  const tasks = p.tasks || [];
  const rows = live.map((e) => {
    const t = tasks.find((x) => x.ref === e.ref);
    const what = e.direct ? 'Session ' + e.key.slice(-5) : t ? t.outcome || t.title : e.ref;
    const counter = e.step && e.total ? ` <span class="c-step num">step ${esc(e.step)} of ${esc(e.total)}</span>` : '';
    return `<span class="c-live-row"><i class="piece w"></i><b>${esc(e.who)}</b> <span class="c-live-what">${esc(clip(what, 60))}</span> <span class="c-live-status">${esc(e.status)}</span>${counter}</span>`;
  }).join('');
  return `<span class="c-live">${rows}</span>`;
}

/**
 * The development pace as counts, the way `pace()` words its text. lastAt, when the page knows
 * it, lets the page keep the last merge time counting up between refreshes.
 */
function paceParts(pc, lastAt) {
  if (!pc?.total) return [];
  const when = lastAt ? `<time data-merged="${esc(lastAt)}" datetime="${esc(lastAt)}">${esc(pc.lastText)}</time>` : esc(pc.lastText);
  return [
    pc.hour ? `<b>${pc.hour}</b> merged in the last hour` : `last merge <b>${when}</b>`,
    pc.day > pc.hour ? `<b>${pc.day}</b> in 24 hours` : '',
    pc.total > pc.day ? `<b>${pc.total}</b> since launch` : '',
    pc.streakHours >= 3 ? `<b>${pc.streakHours}</b> hours in a row` : '',
  ].filter(Boolean);
}

/** One bar per hour for the last 24 hours, oldest first, scaled to the busiest hour. */
export function paceStrip(hours = []) {
  const counts = Array.from({ length: 24 }, (_, i) => Math.max(0, Number(hours[i]) || 0));
  const top = Math.max(1, ...counts);
  const bars = counts.map((n) => `<i style="height:${Math.round((n / top) * 100)}%"${n ? '' : ' class="z"'}></i>`).join('');
  return `<span class="pace-strip" role="img" aria-label="Tasks merged each hour, last 24 hours, oldest first: ${counts.join(', ')}">${bars}</span>`;
}

/** The project toggle and task controls are siblings so each has its own keyboard action. */
export function projectCard(p, { expanded = false, moved = false, live = [] } = {}) {
  const tasks = p.tasks || [];
  const milestones = p.milestones || [];
  const cur = p.current;
  let body;
  if (cur) {
    const f = cur.forecast;
    body = `<span class="c-version">
      <span class="c-head"><b class="c-pct num">${cur.percent}% ready</b> <span class="c-when">${esc(cur.title)}, ${timing(f)}</span></span>
      ${reason(f)}
      <span class="c-benefit"><span>At 100%</span> ${esc(cur.benefit)}</span>
      ${legend(cur, ' in this version')}</span>`;
  } else if (milestones.length) {
    const last = milestones[milestones.length - 1];
    body = `<span class="c-version"><span class="c-head"><b class="c-pct">Shipped</b> <span class="c-when">every planned version, up to ${esc(last.title)}</span></span></span>`;
  } else {
    body = `<span class="c-version"><span class="c-head"><span class="c-when">No version planned yet. Every task counts toward the project as a whole.</span></span></span>`;
  }
  const nextRefs = new Set(cur ? (cur.tasks || []).map((t) => t.ref) : []);
  const outside = tasks.some((t) => t.state !== 'm' && !nextRefs.has(t.ref));
  const overall = outside && p.forecast ? `<span class="c-overall">Whole project, ${timing(p.forecast)}${cur ? '' : reason(p.forecast)}</span>` : '';
  const stats = [
    p.offline ? 'Activity unavailable' : `<b>${(p.working || 0) + (p.sessions?.length || 0)}</b> working now`,
    ...paceParts(p.pace, p.lastMergeAt),
    `<b>${usd(p.spend?.day)}</b> quota used today`,
  ].map((s) => `<span>${s}</span>`).join('');
  return `<div class="card${expanded ? ' on' : ''}${moved ? ' moved' : ''}">
    <button type="button" class="c-name" data-id="${esc(p.id)}" aria-expanded="${expanded ? 'true' : 'false'}" aria-controls="layers-${esc(p.id)}">${esc(p.name)}<span class="c-open" aria-hidden="true">${expanded ? 'Close' : 'Open'}</span></button>
    <span class="c-vision">${esc(p.vision || p.description)}</span>
    ${swarmMap(tasks, nextRefs, p.sessions)}
    ${body}
    ${liveLines(p, live)}
    <span class="c-now num">${stats}</span>
    ${overall}
  </div>`;
}

/** A closed section: a one-line summary you open for the rest. */
const layer = (name, open, summary, body) =>
  `<details data-layer="${name}" class="layer"${open === name ? ' open' : ''}><summary>${esc(clip(summary))}</summary><div class="lbody">${body}</div></details>`;

function versionsLayer(p, open) {
  const list = p.milestones || [];
  const cur = p.current;
  if (!list.length) return layer('versions', open, 'Versions: none planned yet', '<p class="empty">Every task counts toward the project as a whole. Maintainers add versions in <code>project.json</code>.</p>');
  const upcoming = list.filter((ms) => !ms.complete).length;
  const rows = list.map((ms) => {
    const tag = ms.complete ? '<span class="vs done">Shipped</span>' : ms === cur ? '<span class="vs now">Next</span>' : '<span class="vs">Later</span>';
    const when = ms.complete ? '' : `<span class="v-when">${timing(ms.forecast)}</span>${reason(ms.forecast)}`;
    const progress = ms.complete ? `${ms.total}/${ms.total} merged` : `${ms.percent}% ready`;
    return `<li>${tag}<span class="vt"><b>${esc(ms.title)}</b><span>${esc(ms.benefit)}</span>${when}</span><span class="vp num">${pieces(ms.tasks || [])}${progress}</span></li>`;
  }).join('');
  return layer('versions', open, `Versions: ${upcoming} upcoming, ${list.length - upcoming} shipped`,
    `<ol class="vlist">${rows}</ol>${p.backlog ? `<p class="backlog">${plural(p.backlog, 'more task')} in the backlog, in no version yet. They do not change the percentages.</p>` : ''}`);
}

function tasksLayer(p, open, showAll) {
  const tasks = [...(p.tasks || [])].sort((a, b) => ORDER[a.state] - ORDER[b.state]);
  const n = (s) => tasks.filter((t) => t.state === s).length;
  const items = tasks.slice(0, showAll ? tasks.length : SHORT).map((t) => `<li>
      <span class="st"><i class="piece ${t.state}"></i>${LABEL[t.state]}</span>
      <span class="t">${esc(t.outcome || t.title)}<span class="ref">${esc(t.ref)}</span></span>
      <span class="who${t.checkPR ? ' review-check' : ''}">${t.pr ? pullDetails(t, { inList: true }) : t.claim ? `${esc(t.claim.who)}, ${ago(t.claim.t)}` : ''}</span>
    </li>`).join('');
  const more = !showAll && tasks.length > SHORT ? `<button type="button" class="more" id="more">Show all ${tasks.length} tasks</button>` : '';
  return layer('tasks', open, `Tasks: ${n('m')} merged, ${n('r')} in review, ${n('w')} being worked on, ${n('q') ? n('q') + ' claimed without a signal, ' : ''}${n('o')} open`,
    tasks.length ? `<ul class="list">${items}</ul>${more}` : '<p class="empty">No tasks yet.</p>');
}

function paceLayer(p, open) {
  const pc = p.pace;
  if (!pc?.hours) return '';
  const lines = [
    `Best hour: ${pc.bestHour} merged`,
    pc.agentsToday > 0 ? `${plural(pc.agentsToday, 'agent')} merged work in 24 hours` : '',
    pc.leadHours != null ? `Claim to merge: about ${pc.leadHours} hours` : '',
  ].filter(Boolean).map((s) => `<p>${esc(s)}</p>`).join('');
  return layer('pace', open, `Pace: ${pc.text}`, `${paceStrip(pc.hours)}${lines}`);
}

function peopleLayer(p, open) {
  const workers = p.stats?.workers || [];
  const body = workers.length
    ? `<ul class="list">${workers.map((w) => `<li>
        <span class="t"><a href="https://github.com/${esc(w.handle)}">${esc(w.handle)}</a><span class="ref">${esc(w.id)}</span></span>
        <span class="who">${esc((w.runners || []).join(', '))}</span>
        <span class="who num">${plural(w.tasks, 'task')}, ${plural(w.linesChanged, 'line')}, ${usd(w.costUsd)}</span>
      </li>`).join('')}</ul>`
    : '<p class="empty">Nobody has a merged task here yet. The first could be yours.</p>';
  return layer('people', open, `People: ${plural(workers.length, 'person')} with merged work, ${plural(p.weekAgents || 0, 'agent')} this week`.replace('persons', 'people'), body);
}

function joinLayer(p, open, repo, joinStatus, pickedRef, next) {
  if (pickedRef) {
    const intro = next ? `Run this command with the Swarm CLI to work on <strong>${esc(next.title)}</strong>.`
      : 'Your selected task is no longer open. Pick another square or return to the project default.';
    return layer('join', open, `Join: ${pickedRef}`, `<div class="join" id="join">
      <p id="join-status" role="status" ${joinStatus && next ? '' : 'hidden'}><strong>${esc(joinStatus || '')}</strong></p>
      <p>${intro}</p>
      ${next ? `<div class="cmd"><code id="cmd">${esc(`swarm run --task ${next.ref} --repo ${repo}`)}</code><button type="button" id="copy">Copy</button></div>
      <p>In Claude with the <a href="#start">plugin installed</a>, say <code>Do Swarm task ${esc(next.ref)} for ${esc(repo)}.</code></p>` : ''}
      <button type="button" class="reset-pick" id="reset-pick">Use project default</button>
    </div>`);
  }
  const say = `Do one Swarm task for ${repo}#${p.id}`;
  const install = `claude plugin install swarm --marketplace ${repo}`;
  return layer('join', open, `Join: put your quota on ${p.name}`, `<div class="join" id="join">
      <p id="join-status" ${joinStatus ? '' : 'hidden'}><strong>${esc(joinStatus || '')}</strong></p>
      <p>From a terminal, this installs the plugin and starts a task on ${esc(p.name)}:</p>
      <div class="cmd"><code id="cmd">${esc(`${install}; claude "${say}"`)}</code><button type="button" id="copy">Copy</button></div>
      <p>In the desktop app or claude.ai: Customize, Plugins, Add marketplace, <code>${esc(repo)}</code>, then say <code>${esc(say)}</code>.</p>
    </div>`);
}

/**
 * The details of one project, under its card: the next open task and the "Work on" button, then
 * one closed layer each for versions, who builds what, tasks, pace, people and how to join.
 * story: { line, html } from the page, which has the live claims and pull requests.
 */
export function projectLayers(p, { open = null, showAll = false, story = null, cta = null, joinStatus = '', repo = 'serg1210/swarm', pickedRef = null } = {}) {
  const next = selectedTask(p, pickedRef);
  const label = pickedRef && !next ? 'Task unavailable' : cta || (next ? `Work on "${clip(String(next.outcome || next.title).replace(/`/g, ''), 36)}" →` : 'Nothing open');
  const empty = pickedRef ? 'This task is no longer open.' : 'No tasks are open right now.';
  const head = `<div class="phead">
    <div>
      <p class="next"><span>${pickedRef ? 'Selected' : 'Open now'}</span> ${next ? esc(String(next.outcome || next.title).replace(/`/g, '')) : empty}</p>
    </div>
    <button type="button" class="primary" id="work" ${next ? '' : 'disabled'}>${esc(label)}</button>
  </div>`;
  return head + [
    versionsLayer(p, open),
    story ? layer('story', open, story.line, story.html) : '',
    tasksLayer(p, open, showAll),
    paceLayer(p, open),
    peopleLayer(p, open),
    joinLayer(p, open, repo, joinStatus, pickedRef, next),
  ].join('');
}
