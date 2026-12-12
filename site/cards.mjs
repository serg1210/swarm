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

const ORDER = { w: 0, r: 1, o: 2, m: 3 };
const LABEL = { m: 'Merged', r: 'In review', w: 'Working', o: 'Open' };
const SHORT = 8;

const stateOf = (task) => Object.hasOwn(LABEL, task.state) ? task.state : 'o';
const square = (t, next = false) => {
  const state = stateOf(t);
  return `<i class="${state}${next ? ' v' : ''}" data-ref="${esc(t.ref)}" role="button" tabindex="0" aria-label="${esc(t.title)}, ${LABEL[state]}" aria-haspopup="dialog" aria-expanded="false" aria-controls="task-tip" aria-describedby="piece-help"></i>`;
};

function pullLink(pr) {
  const number = '#' + esc(pr.n);
  try {
    if (new URL(pr.url).protocol === 'https:') return `<a href="${esc(pr.url)}">${number}</a>`;
  } catch { /* Keep the number even when the snapshot has no usable URL. */ }
  return number;
}

/** Content for the single task preview shared by both maps. */
export function pieceTip(task) {
  const state = stateOf(task);
  const size = task.size === 'S' ? 'small' : task.size === 'L' ? 'large' : 'medium';
  const who = task.pr ? `${pullLink(task.pr)} by ${esc(task.pr.who)}`
    : task.claim ? `Claimed by ${esc(task.claim.who)}`
    : task.receipt?.handle ? `By ${esc(task.receipt.handle)}` : '';
  return `<div class="tip-meta"><i aria-hidden="true" class="piece ${state}"></i><b>${LABEL[state]}</b> · ${size}</div>
    <strong id="piece-title">${esc(task.title)}</strong>
    ${task.outcome ? `<p>${esc(task.outcome)}</p>` : ''}
    ${who ? `<div class="tip-who">${who}</div>` : ''}
    ${task.state === 'o' ? `<button type="button" data-task="${esc(task.ref)}">Work on this</button>` : ''}`;
}

export const forecastText = (f) => (!f ? 'no pace yet' : f.likely <= 0 ? 'ready now' : `likely ${f.likelyText}`);
const etaText = (days) => (days == null ? 'no pace yet' : days === 0 ? 'done' : days < 1 ? Math.max(1, Math.round(days * 24)) + 'h' : days < 14 ? Math.round(days) + 'd' : Math.round(days / 7) + 'w');

/** One segment per task: merged, in review, being worked on, open. */
export function pieces(list) {
  const sorted = [...list].sort((a, b) => 'mrwo'.indexOf(a.state) - 'mrwo'.indexOf(b.state));
  const n = (s) => list.filter((t) => t.state === s).length;
  const title = `${n('m')} merged, ${n('r')} in review, ${n('w')} being worked on, ${n('o')} open`;
  return `<span class="pieces" role="group" aria-label="${title}">${sorted.map((t) => square(t)).join('')}</span>`;
}

/**
 * The project as a torrent's piece map: one piece per task, merged first, the next version's
 * pieces underlined. It fills in as agents finish work, wherever they are.
 */
export function swarmMap(tasks, nextRefs = new Set()) {
  const key = (t) => 'mrwo'.indexOf(t.state) * 2 + (nextRefs.has(t.ref) ? 0 : 1);
  const sorted = [...tasks].sort((a, b) => key(a) - key(b));
  const n = (s) => tasks.filter((t) => t.state === s).length;
  const pct = tasks.length ? Math.round((n('m') / tasks.length) * 100) : 0;
  const title = `${n('m')} merged, ${n('r')} in review, ${n('w')} being worked on, ${n('o')} open`;
  const parts = [
    `<span><b>${n('m')}</b> of ${plural(tasks.length, 'task')} merged</span>`,
    n('r') ? `<span><i class="piece r"></i>${n('r')} in review</span>` : '',
    n('w') ? `<span><i class="piece w"></i>${n('w')} being worked on</span>` : '',
    n('o') ? `<span><i class="piece o"></i>${n('o')} open</span>` : '',
    nextRefs.size ? '<span><i class="piece v"></i>next version</span>' : '',
  ].join('');
  return `<span class="map"><span class="pieces big" role="group" aria-label="${title}">${sorted.map((t) => square(t, nextRefs.has(t.ref))).join('')}</span><b class="map-pct num">${pct}%</b></span>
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
    const what = t ? t.outcome || t.title : e.ref;
    const counter = e.step && e.total ? ` <span class="c-step num">step ${esc(e.step)} of ${esc(e.total)}</span>` : '';
    return `<span class="c-live-row"><i class="piece w"></i><b>${esc(e.who)}</b> <span class="c-live-what">${esc(clip(what, 60))}</span> <span class="c-live-status">${esc(e.status)}</span>${counter}</span>`;
  }).join('');
  return `<span class="c-live">${rows}</span>`;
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
      <span class="c-head"><b class="c-pct num">${cur.percent}% ready</b> <span class="c-when">${esc(cur.title)}, ${esc(forecastText(f))}</span>${f && f.conservative > f.likely ? ` <span class="c-sure">(85% sure: ${esc(f.conservativeText)})</span>` : ''}</span>
      <span class="c-benefit"><span>At 100%</span> ${esc(cur.benefit)}</span>
      ${legend(cur, ' in this version')}</span>`;
  } else if (milestones.length) {
    const last = milestones[milestones.length - 1];
    body = `<span class="c-version"><span class="c-head"><b class="c-pct">Shipped</b> <span class="c-when">every planned version, up to ${esc(last.title)}</span></span></span>`;
  } else {
    body = `<span class="c-version"><span class="c-head"><span class="c-when">No version planned yet. Every task counts toward the project as a whole.</span></span></span>`;
  }
  const nextRefs = new Set(cur ? (cur.tasks || []).map((t) => t.ref) : []);
  const stats = [
    `<b>${p.working || 0}</b> working now`,
    `<b>${usd(p.pace?.dayPace)}</b> on pace today`,
    `<b>${usd(p.pace?.weekPace)}</b> on pace this week`,
    p.eta > 0 ? `<b>${etaText(p.eta)}</b> to merge the rest` : '',
  ].filter(Boolean).map((s) => `<span>${s}</span>`).join('');
  return `<div class="card${expanded ? ' on' : ''}${moved ? ' moved' : ''}">
    <button type="button" class="c-name" data-id="${esc(p.id)}" aria-expanded="${expanded ? 'true' : 'false'}" aria-controls="layers-${esc(p.id)}">${esc(p.name)}<span class="c-open" aria-hidden="true">${expanded ? 'Close' : 'Open'}</span></button>
    <span class="c-vision">${esc(p.vision || p.description)}</span>
    ${swarmMap(tasks, nextRefs)}
    ${body}
    ${liveLines(p, live)}
    <span class="c-now num">${stats}</span>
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
    const when = ms.complete ? `${ms.total}/${ms.total} merged` : `${ms.percent}%, ${esc(forecastText(ms.forecast))}`;
    return `<li>${tag}<span class="vt"><b>${esc(ms.title)}</b><span>${esc(ms.benefit)}</span></span><span class="vp num">${pieces(ms.tasks || [])}${when}</span></li>`;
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
      <span class="who">${t.pr ? `${pullLink(t.pr)} ${esc(t.pr.who)}` : t.claim ? `${esc(t.claim.who)}, ${ago(t.claim.t)}` : ''}</span>
    </li>`).join('');
  const more = !showAll && tasks.length > SHORT ? `<button type="button" class="more" id="more">Show all ${tasks.length} tasks</button>` : '';
  return layer('tasks', open, `Tasks: ${n('m')} merged, ${n('r')} in review, ${n('w')} being worked on, ${n('o')} open`,
    tasks.length ? `<ul class="list">${items}</ul>${more}` : '<p class="empty">No tasks yet.</p>');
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
 * one closed layer each for versions, who builds what, tasks, people and how to join.
 * story: { line, html } from the page, which has the live claims and pull requests.
 */
export function projectLayers(p, { open = null, showAll = false, story = null, cta = null, joinStatus = '', repo = 'serg1210/swarm', pickedRef = null } = {}) {
  const next = selectedTask(p, pickedRef);
  const label = pickedRef && !next ? 'Task unavailable' : cta || (next ? `Work on "${clip(String(next.outcome || next.title).replace(/`/g, ''), 36)}" →` : 'Nothing open');
  const empty = pickedRef ? 'This task is no longer open.' : 'Nothing. Every task is merged or in review.';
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
    peopleLayer(p, open),
    joinLayer(p, open, repo, joinStatus, pickedRef, next),
  ].join('');
}
