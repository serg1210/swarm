import { versionChecklist } from './checklist.mjs';
import { taskLink } from './target-links.mjs';
import { validRepo, runnerLabels } from './target-command.mjs';
// Live implementation of the project list in design #130. All labels from GitHub are text.
import { selectedTask, forecastText } from './cards.mjs';
import { adoptCommand } from './adopt.mjs';
import { assistantNote, openLink } from './help.mjs';
import { dayText, keptText, promiseLine } from './promise.mjs';
import { pullLinks, taskGoal } from './first.mjs';

const repo = 'serg1210/swarm';
const base = 'https://github.com/' + repo;
const esc = s => String(s ?? '').replace(/[&<>"']/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[x]));
const dollars = value => '$' + (Number.isFinite(value) ? value : 0).toFixed(2);
const names = { u: 'Availability unknown', q: 'Claimed · no recent signal', m: 'Done', w: 'Working', r: 'Open PR', o: 'Open' };
const working = p => p.working + (p.sessions?.length || 0);
const values = {
  progress: p => p.tasks.length ? p.merged / p.tasks.length : 0, open: p => p.open,
  working, review: p => p.review, quota: p => p.spend?.week || 0,
};
export function sortProjects(projects, key = 'open', direction = 'descending') {
  const value = Object.hasOwn(values, key) ? values[key] : values.open;
  const sign = direction === 'ascending' ? 1 : -1;
  return [...projects].sort((a, b) => sign * (value(a) - value(b)) || b.open - a.open ||
    String(a.name).localeCompare(String(b.name)));
}

function chip(p) {
  if (p.available === false) return '<span class="chip">Data unavailable</span>';
  if (p.tasks.some(t => t.state === 'u')) return '<span class="chip">Availability unknown</span>';
  if (p.open) return `<span class="chip open">${p.open} open</span>`;
  if (working(p)) return '<span class="chip work">Working</span>';
  if (p.review) return '<span class="chip review">Open PR</span>';
  if (p.tasks.some(t => t.state === 'q')) return '<span class="chip">Claimed · quiet</span>';
  if (!p.tasks.length) return '<span class="chip new">New</span>';
  return '<span class="chip done">✓ Tasks done</span>';
}

const order = 'mrwqou';
const stateOf = t => Object.hasOwn(names, t.state) ? t.state : 'u';
const taskLabel = (t, goal) => t.title + ', ' + names[stateOf(t)] + (goal.has(t.ref) ? ', next goal' : '');

export function stripTasks(p, mode) {
  // In order keeps the catalog order, including across state changes.
  const tasks = mode === 'stacked' ? [...p.tasks].sort((a, b) =>
    order.indexOf(stateOf(a)) - order.indexOf(stateOf(b))) : p.tasks;
  return { tasks, goal: new Set(p.current?.tasks?.map(t => t.ref)) };
}

// Beyond individual button widths, show the state mix in each column. One
// native slider still addresses every task, even several at the same pixel.
function columns(tasks, goal) {
  const n = Math.min(tasks.length, 144);
  let html = '';
  for (let i = 0; i < n; i++) {
    const start = Math.floor(i * tasks.length / n);
    const end = Math.floor((i + 1) * tasks.length / n);
    const counts = new Map();
    let next = false;
    for (let j = start; j < end; j++) {
      const state = stateOf(tasks[j]);
      counts.set(state, (counts.get(state) || 0) + 1);
      if (goal.has(tasks[j].ref)) next = true;
    }
    const bands = [...order].filter(s => counts.has(s)).map(s =>
      `<i class="slice ${s}" style="flex:${counts.get(s)}"></i>`).join('');
    html += `<span class="bin${next ? ' v' : ''}" style="flex:${end - start}" aria-hidden="true">${bands}</span>`;
  }
  return html;
}

export function selectSlice(input, strip, index) {
  const { tasks, goal } = strip;
  const task = tasks[index];
  if (!task) return;
  input.value = index;
  input.dataset.ref = task.ref;
  input.setAttribute('aria-valuetext', taskLabel(task, goal));
  input.parentElement.style.setProperty('--cursor', (index + 0.5) * 100 / tasks.length + '%');
}

// An empty list from a project that could not be read says nothing about its tasks or versions.
const emptyText = (p, text) => p.available === false && !p.tasks.length ? 'Project data unavailable' : text;

function progress(p, group, mode, pin) {
  const { tasks, goal } = stripTasks(p, mode);
  if (!tasks.length) return `<span class="muted small">${emptyText(p, 'No tasks yet')}</span>`;
  const index = tasks.findIndex(t => t.ref === pin);
  const marker = index < 0 ? '' : `<i class="pin" aria-hidden="true" style="left:${(index + .5) * 100 / tasks.length}%"></i>`;
  const ratio = 100 * p.merged / tasks.length;
  const id = 'sq-' + group + '-' + (p.key ? esc(p.key) + '-' : '');
  const attrs = 'aria-haspopup="dialog" aria-expanded="false" aria-controls="task-tip" aria-describedby="piece-help"';
  const label = `Tasks in ${esc(p.name)}. Use arrow keys to move.`;
  // At the narrowest desktop width (170px), only seven 24px targets fit.
  const dense = tasks.length > 7;
  const pieces = dense ? columns(tasks, goal) +
    `<input type="range" class="scrub" id="${id}cursor" min="0" max="${tasks.length - 1}" value="0" step="1"
      data-ref="${esc(tasks[0].ref)}" aria-label="${label}" aria-valuetext="${esc(taskLabel(tasks[0], goal))}" ${attrs}>`
    : tasks.map((t, i) => `<button type="button" id="${id}${esc(t.ref)}" class="sq ${stateOf(t)}${goal.has(t.ref) ? ' v' : ''}" data-ref="${esc(t.ref)}" tabindex="${i ? -1 : 0}" aria-label="${esc(taskLabel(t, goal))}" ${attrs}></button>`).join('');
  const manual = tasks.filter(t => t.state === 'm' && t.deliveredBy === 'maintainer' && !t.pr).length;
  const split = manual && p.pace && p.pace.total + manual === p.merged
    ? `<div class="breakdown">${p.pace.total} merged · ${manual} by maintainer</div>` : '';
  return `<div class="progress-text num"><span>${p.merged} / ${tasks.length} done</span></div>
    <div class="merged-track" aria-hidden="true"><i style="width:${ratio}%"></i></div>
    <div class="bar-sq${dense ? ' dense' : ''}" role="group" aria-label="${label}">${pieces}${marker}</div>${split}`;
}

// The same GitHub activity is shown in all three views.
// Only the visible text animates. Screen readers get the complete status once.
export function agentLine(e, label, view = 'row', drawer) {
  const compact = view === 'row';
  const tag = view === 'feed' ? 'li' : 'p';
  const key = JSON.stringify([e.repo || repo, e.ref, e.key, e.who, e.claimId]);
  const href = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/(issues|pull)\/\d+(#issuecomment-\d+)?$/.test(e.url) && e.url.startsWith('https://github.com/' + (e.repo || repo) + '/') ? e.url : null;
  const owner = href ? `<a class="ll-who" href="${esc(href)}">${esc(e.who)}</a>` : `<b class="ll-who">${esc(e.who)}</b>`;
  const status = esc(e.status);
  const step = e.step && e.total ? `<span class="ll-step num">step ${esc(e.step)} of ${esc(e.total)}</span>` : '';
  const at = esc(e.at);
  const locate = view !== 'feed' && view !== 'ticker' && !e.direct && e.ref;
  const message = `<span class="ll-full">${status}</span><span aria-hidden="true" class="ll-status" data-status="${status}">${status}</span>`;
  if (drawer) {
    const session = e.direct ? 'Session ' + String(e.key).slice(-5) : '';
    const text = `<span class="spin" aria-hidden="true">✳</span> <span class="ll-message">${message}</span> · <span class="ll-task">${esc(session || label)}</span> ${step}`;
    const content = `${initial(e.who)}<b>${esc(e.who)}</b><span class="chip work">Working</span>
      <time class="num" aria-live="off" title="Time since the last update" datetime="${at}" data-at="${at}"></time>
      <span class="assignment-text">${text}</span>`;
    const attrs = `class="assignment" data-line="${esc(key)}"`;
    if (e.direct) return href ? `<a ${attrs} href="${esc(href)}">${content}</a>` : `<div ${attrs}>${content}</div>`;
    return pinButton(drawer, e.ref, content, attrs);
  }
  const activity = locate
    ? `<button type="button" class="ll-message" data-locate="${esc(e.ref)}" title="Show task on progress bar" aria-label="${status}. Locate ${esc(label)} on the progress bar">${message}</button>`
    : `<span class="ll-message">${message}</span>`;
  return `<${tag} class="ll${compact ? ' compact' : ''}" data-line="${esc(key)}">
    <span class="spin" aria-hidden="true">✳</span>${owner}
    <span class="ll-task">${esc(label)}</span>
    ${activity}
    ${step}<time class="ll-meta num" aria-live="off" title="Time since the last update" datetime="${at}" data-at="${at}"></time>
  </${tag}>`;
}

function signalsFor(p, entries) {
  return entries.filter(e => (e.repo || repo) === (p.repo || repo) && (e.direct ? e.project === p.id : p.tasks.some(t => t.ref === e.ref && t.state === 'w')));
}

function liveLines(p, entries, compact) {
  const active = signalsFor(p, entries);
  if (!active.length) return '';
  return '<div class="live-lines">' + active.map(e => {
    const task = p.tasks.find(t => t.ref === e.ref);
    return agentLine(e, task?.title || 'Session ' + String(e.key).slice(-5), compact ? 'row' : 'overview');
  }).join('') + '</div>';
}

const action = (p, kind, label, style = 'link') =>
  `<button type="button" class="${style}" data-action="${kind}" data-pid="${esc(p.key || p.id)}">${label}</button>`;
const suggest = p => action(p, 'suggest', 'Suggest a task', 'btn quiet sm');
const contribute = p => action(p, 'contribute', 'Contribute', 'btn primary sm');
// An external project is read only once opened: opening Contribute reads it before any start.
const unconfirmed = p => Boolean(p.repo) && p.repo !== repo && p.available !== false && p.availabilityKnown === false && p.tasks.some(t => t.state === 'u');
const vision = p => action(p, 'vision', 'Read vision');
const trailer = p => action(p, 'trailer', 'Watch trailer');
const letters = p => String(p.name || p.id).split(/\s+/).slice(0, 2).map(s => s.charAt(0)).join('').toUpperCase();
const count = (n, cls) => `<span class="${n ? cls : 'zero'}">${n}</span>`;
const oneLine = p => p.repo && p.repo !== repo ? p.repo : ({ __proto__: null, core: 'Turn unused AI credits into tested open-source changes.', gtm: 'Help people discover Swarm with clear, verified examples.' })[p.id] || p.description || p.vision;

// Counts only: see docs/PACE.md. The last merge time ticks on the page between refreshes.
function paceLine(p) {
  const x = p.pace;
  if (!x?.total) return '';
  const last = p.lastMergeAt ? `<time data-ago="${esc(p.lastMergeAt)}">${esc(x.lastText)}</time>` : esc(x.lastText);
  const parts = [x.hour ? `<b>${x.hour}</b> merged in the last hour` : `last merge <b>${last}</b>`];
  if (x.day > x.hour) parts.push(`<b>${x.day}</b> in 24 hours`);
  if (x.total > x.day) parts.push(`<b>${x.total}</b> since launch`);
  if (x.streakHours >= 3) parts.push(`<b>${x.streakHours}</b> hours in a row`);
  return `<p class="pace">Task PRs · ${parts.join(' · ')}</p>`;
}

export function paceStrip(hours = []) {
  const counts = Array.from({ length: 24 }, (_, i) => Math.max(0, Number(hours[i]) || 0));
  const top = Math.max(1, ...counts);
  const bars = counts.map(n => `<i style="height:${Math.round(100 * n / top)}%"></i>`).join('');
  return `<div class="pace-strip" role="img" aria-label="Tasks merged per hour, last 24 hours, oldest first: ${counts.join(', ')}">${bars}</div>`;
}

const initial = who => `<span class="initial" aria-hidden="true">${esc(String(who || '').slice(0, 2).toUpperCase())}</span>`;
function pinButton({ id, pin }, ref, content, attrs = 'class="assignment"') {
  return `<button type="button" ${attrs} id="pin-${id}-${esc(ref)}" data-pin="${esc(ref)}"
    aria-pressed="${ref === pin}" title="Highlight task on progress bar">${content}</button>`;
}

function projectDrawer(p, active, state) {
  const { id, pin, more, onlyPRs } = state;
  const reviews = p.tasks.filter(t => t.state === 'r');
  const busy = active.length + reviews.length;
  const open = busy || onlyPRs ? [] : p.tasks.filter(t => t.state === 'o');
  const total = busy || open.length;
  const limit = busy ? Math.max(6, active.length) : 2;
  const visible = more ? total : limit;
  const heading = onlyPRs ? (p.reviewsUnknown ? 'PRs unconfirmed' : 'Tasks with an open PR') : busy ? (active.length ? 'Agent activity and open PRs' : 'Tasks with an open PR') : total ? 'Open tasks' :
    p.available === false || p.tasks.some(t => t.state === 'u') ? 'Availability unknown' :
    !p.tasks.length ? 'No tasks yet' : p.tasks.length === p.merged ? 'All tasks done' : 'No active check-ins';
  const byRef = new Map(p.tasks.map(t => [t.ref, t]));
  const cards = active.map(e => agentLine(e, byRef.get(e.ref)?.title, 'drawer', state));
  for (const t of reviews.slice(0, visible - active.length)) {
    const who = t.pr?.who || 'Pull request';
    const number = validRepo(p.repo || repo) && Number.isSafeInteger(t.pr?.n) && t.pr.n > 0
      ? `<a href="https://github.com/${esc(p.repo || repo)}/pull/${t.pr.n}">#${t.pr.n} ↗</a>` : '';
    const time = t.pr?.created ? `<time title="Pull request opened" data-ago="${esc(t.pr.created)}"></time>` : '';
    const card = pinButton(state, t.ref, `${initial(who)}<b>${esc(who)}</b>
      <span class="chip review">${t.pr?.draft ? 'Draft PR' : 'Open PR'}</span>${time}
      <span class="assignment-text">${esc(t.title)}</span>`);
    cards.push(`<div class="pr-assignment">${card}${number}</div>`);
  }
  for (const t of open.slice(0, visible)) {
    cards.push(`<button class="assignment available" type="button" data-view-task="${esc(t.ref)}" id="view-${id}-${esc(t.ref)}">
      ${initial('↗')}<b>${esc(t.title)}</b><span class="view">View →</span>
      <span class="assignment-text">${esc(t.outcome || t.ref)}</span></button>`);
  }
  return `<tr class="drawer" id="drawer-${id}" data-owner="${id}"><td colspan="7">
    <div class="drawer-head"><strong>${heading}${total ? ' (' + total + ')' : ''}</strong>
      ${pin ? action(p, 'clear', 'Clear highlight') : ''}${action(p, 'details', 'Project details')}${action(p, 'tasks', 'All tasks →')}</div>
    ${cards.length ? '<div class="assignments">' + cards.join('') + '</div>' : ''}
    ${!onlyPRs && total > limit ? `<button class="link" id="more-${id}" type="button" data-action="more" data-pid="${id}" aria-expanded="${Boolean(more)}">${more ? 'Show fewer' : 'Show ' + (total - limit) + ' more'}</button>` : ''}
  </td></tr>`;
}

export function projectCard(p, live = [], selected = false, mode = 'radar', drawer = {}) {
  const id = esc(p.key || p.id);
  const active = signalsFor(p, live);
  const expanded = Boolean(drawer.expanded);
  const pin = expanded && p.tasks.some(t => t.ref === drawer.pin && ['w', 'r'].includes(t.state)) ? drawer.pin : null;
  const quota = p.spend ? dollars(values.quota(p)) : '—';
  const slug = validRepo(p.repo) ? p.repo.toLowerCase() : '';
  const upstream = slug && slug !== repo && Number.isSafeInteger(p.repoId) && p.repoId > 0
    ? `<a class="desc" href="?project=${encodeURIComponent(slug)}&amp;repositoryId=${p.repoId}" data-repository="${esc(slug)}" data-repo-id="${p.repoId}">All GitHub work · ${esc(p.repo)}</a>` : '';
  return `<tr class="prow${selected ? ' sel' : ''}" data-pid="${id}" id="row-${id}">
    <td class="c-proj"><div class="pc"><span class="chevron" aria-hidden="true"></span>
      <button type="button" class="thumb" id="watch-${id}" data-action="trailer" data-pid="${id}" aria-label="Watch trailer for ${esc(p.name)}">
        <span aria-hidden="true">${esc(letters(p))}</span><i aria-hidden="true">▶</i>
      </button>
      <div class="who-what">
        <div class="nm"><button class="pname" type="button" id="project-${id}" aria-expanded="${expanded}"${expanded ? ' aria-controls="drawer-' + id + '"' : ''}>${esc(p.name)}</button>${active.length ? `<span class="chip work"><i class="pulse"></i>${active.length} active</span>` : chip(p)}</div>
        <p class="desc">${esc(oneLine(p))}</p>${upstream}<div class="project-meta">${paceLine(p)}${vision(p)}</div>${expanded && !drawer.onlyPRs ? '' : liveLines(p, live, true)}
      </div></div></td>
    <td class="c-prog"><div class="prog">${progress(p, 'row', mode, pin)}</div></td>
    <td class="c-num num" data-label="Open">${p.availabilityKnown === false ? '—' : count(p.open, '')}</td>
    <td class="c-num num" data-label="Working">${p.offline ? '—' : count(working(p), 'n-work')}</td>
    <td class="c-num num" data-label="With PR">${p.reviewsUnknown ? '—' : p.review
      ? `<button type="button" class="pr-count n-rev" data-action="prs" data-pid="${id}" aria-label="Show ${p.review} tasks with an open PR in ${esc(p.name)}" aria-expanded="${Boolean(drawer.onlyPRs)}">${p.review}</button>`
      : count(0, '')}</td>
    <td class="c-num num" data-label="Quota"><span class="wide">${quota}</span></td>
    <td class="c-act">${p.open || unconfirmed(p) ? contribute(p) : reviewLink(p) || suggest(p)}</td>
  </tr>${expanded ? projectDrawer(p, drawer.onlyPRs ? [] : active, { id, pin, onlyPRs: drawer.onlyPRs, more: drawer.onlyPRs || drawer.more }) : ''}`;
}

export function taskRequest(project, ref, destination = repo) {
  if (!validRepo(destination)) return null;
  if (!/^[a-z0-9][a-z0-9-]*$/.test(project)) return null;
  const target = destination + '#' + project;
  if (!ref) return 'Do one Swarm task for ' + target + '.';
  if (typeof ref !== 'string' || !ref.startsWith(project + '/') || !/^[a-z0-9-]+\/[a-z0-9][a-z0-9-]*$/.test(ref)) return null;
  return 'Do only Swarm task ' + ref + ' for ' + target + '. If it is unavailable, stop.';
}

function more(items, expanded, limit = 4) {
  const short = items.length > limit;
  const toggle = short ? `<button class="link" id="show-more" type="button" aria-expanded="${expanded}">${expanded ? 'Show fewer' : 'Show all ' + items.length}</button>` : '';
  return `<ul class="rows">${items.slice(0, expanded ? items.length : limit).join('')}</ul>${toggle}`;
}

function taskRows(p, expanded) {
  const base = 'https://github.com/' + esc(p.repo || repo);
  const rows = [...p.tasks].sort((a,b) => 'owrqum'.indexOf(a.state) - 'owrqum'.indexOf(b.state)).map(t => {
    const pr = Number.isSafeInteger(t.pr?.n) && t.pr.n > 0 ? `<a href="${base}/pull/${t.pr.n}">${t.checkPR ? 'Check PR ' : ''}#${t.pr.n}</a>` : '';
    const who = t.pr?.who || t.claim?.who || t.receipt?.handle;
    return `<li><span class="dot ${esc(t.state)}" aria-hidden="true"></span><span class="t">${esc(t.title)}
      <span class="sub">${esc(names[t.state])}${who ? ' · ' + esc(who) : ''} ${pr}</span></span>
      ${t.state === 'o' ? `<button type="button" class="btn quiet sm" data-task="${esc(t.ref)}">Work on this</button>` : ''}</li>`;
  });
  return rows.length ? more(rows, expanded) : `<p class="pad">${emptyText(p, 'No tasks published yet')}.</p>`;
}

const stages = { playable: 'Playable', 'vertical-slice': 'Vertical slice', alpha: 'Alpha', beta: 'Beta', '1.0': '1.0' };

function safeBuildUrl(value) {
  if (typeof value !== 'string' || !/^https:\/\/[^/\\\s]/i.test(value) || /[\\\s\x00-\x1f\x7f]/.test(value)) return '';
  try {
    const url = new URL(value);
    if (url.username || url.password) return '';
    return value;
  } catch {
    return '';
  }
}

// A demo listed by a maintainer is a preview. Only the delivery record can
// identify a verified public build, and a withdrawal retires both links.
export function publicBuild({ delivery, demo }, now = Date.now()) {
  if (delivery?.state === 'withdrawn' || (delivery?.expiresAt && !(Date.parse(delivery.expiresAt) > now))) return { withdrawn:true };
  const url = safeBuildUrl(delivery?.url);
  if (delivery?.state === 'available' && url && typeof delivery.build === 'string' && delivery.build.trim() &&
      dayText(delivery.verifiedAt) && Date.parse(delivery.verifiedAt) <= now) return { url, verified:true };
  return { url:safeBuildUrl(demo), verified:false };
}

function deliveryLine({ delivery, demo, promise }) {
  const release = publicBuild({ delivery, demo });
  if (release.withdrawn) return 'Public build withdrawn';
  const link = release.url ? `<a href="${esc(release.url)}" rel="noopener">Try it</a>` : '';
  if (release.verified) {
    const { build, verifiedAt } = delivery;
    const utc = new Date(verifiedAt).toISOString().slice(0, 16).replace('T', ' ');
    const target = delivery.targetAt || promise?.promiseAt;
    const result = promiseLine({ promiseAt: target, shippedAt: verifiedAt });
    const timing = result ? ` · Target ${dayText(target)} · ${esc(result)}` : '';
    return `Available · Build ${esc(build)} · Verified <time datetime="${esc(verifiedAt)}">${utc} UTC</time>${timing} · ${link}`;
  }
  const target = delivery?.targetAt;
  const date = dayText(target) ? ` · Release target ${esc(target)}` : '';
  const preview = link ? ` · Unverified demo · ${link}` : '';
  return delivery || link ? 'Public release unconfirmed' + date + preview : '';
}

function effortLine({ complete, effort }) {
  if (complete || !Number.isFinite(effort?.tokens) || effort.tokens <= 0) return '';
  const hours = Number.isFinite(effort.hours) && effort.hours > 0 ? Math.ceil(effort.hours) : null;
  return `Estimated effort · ${effort.tokens.toLocaleString('en-US')} tokens` +
    (hours ? ` · about ${hours} hour${hours === 1 ? '' : 's'} at recent usage` : '');
}

function mergeTiming(ms) {
  // The promise's historical shippedAt is the last task receipt, not a public release.
  if (ms.complete) {
    const line = ms.promise?.shippedAt && promiseLine(ms.promise);
    return line ? line.replace(/^Shipped /, 'Merged ') : '';
  }
  const hours = ms.forecast?.likely;
  const known = Number.isFinite(hours) && hours > 0;
  const likely = known ? new Date(Date.now() + hours * 3_600_000) : null;
  const likelyAt = Number.isFinite(likely?.getTime()) ? likely.toISOString() : null;
  const line = ms.promise && promiseLine({ promiseAt: ms.promise.promiseAt, likelyAt });
  const forecast = forecastText(known ? ms.forecast : null);
  return line ? (known ? forecast + ' · ' : '') + line : forecast;
}

const priority = (p, m) => m.id === p.current?.id ? 0 : m.delivery ? 1 : 2;
function checklistControl(ms, index) {
  const text = versionChecklist(ms);
  if (!text) return '';
  const id = 'version-checklist-' + index;
  return `<span class="version-copy">
    <button type="button" class="link" data-copy="${id}" aria-label="Copy checklist for ${esc(ms.title)}" aria-controls="${id}">Copy checklist</button>
    <span class="sub" role="status"></span>
    <code id="${id}" hidden>${esc(text)}</code>
  </span>`;
}

const roadmap = (p, withCopy = false) => [...(p.milestones || [])].sort((a, b) => priority(p, a) - priority(p, b)).map((ms, index) => {
  const current = ms.id === p.current?.id;
  const stage = typeof ms.stage === 'string' && Object.hasOwn(stages, ms.stage) ? `<span class="chip">${stages[ms.stage]}</span> ` : '';
  const timing = (ms.complete ? '' : 'Merge forecast · ') + esc(mergeTiming(ms));
  const details = [timing, effortLine(ms), deliveryLine(ms)].filter(Boolean);
  return `<li><span class="chip ${ms.complete ? 'done' : current ? 'now' : ''}">${ms.complete ? 'Done' : current ? 'Next goal' : 'Planned'}</span>
    <span class="t">${stage}<b>${esc(ms.title)}</b> · ${esc(ms.done)}/${esc(ms.total)} done${ms.benefit ? ' — ' + esc(ms.benefit) : ''}
      ${details.map(text => `<span class="sub">${text}</span>`).join(' ')}
      ${withCopy ? checklistControl(ms, index) : ''}</span></li>`;
});

function reviewLink(p, inline = false) {
  if (!validRepo(p.repo ?? repo) || p.availabilityKnown === false || p.available === false || p.reviewsUnknown) return '';
  const pr = p.tasks.find(t => t.state === 'r' && !t.pr?.draft && !t.pr?.merged && !t.pr?.closed &&
    Number.isSafeInteger(t.pr?.n) && t.pr.n > 0)?.pr;
  const style = inline ? '' : ' class="btn quiet sm"';
  return pr ? '<a' + style + ' href="https://github.com/' + (p.repo || repo) + '/pull/' + pr.n +
    '">Read pull request #' + pr.n + '</a>' : '';
}

function taskHeading(p, task) {
  const goal = taskGoal(p, task);
  return `<p class="lead-s">${esc(p.repo ?? repo)} · ${esc(task.ref)}</p>
    <p class="next-task">${esc(task.title)}</p>
    ${task.outcome ? `<p class="small">${esc(task.outcome)}</p>` : ''}
    ${goal ? `<p class="small">${esc(goal)}</p>` : ''}`;
}

const signIn = { claude: 'claude auth login', codex: 'codex login', opencode: 'opencode auth login' };

/** What one start costs and may publish. Shown beside every button that starts a run. */
export const startTerms = runner => `${runner === 'opencode' ? 'OpenCode bills your provider for one attempt to make this change, stopped at your per-attempt budget (default $3.00).' : 'Your AI quota covers one attempt to make this change and run the project checks.'} Starting may publish a fork, a task claim and progress updates under your GitHub account. If checks pass, your AI can open a public pull request for review.`;

function join(p, picked, runner, paired, result) {
  const destination = p.repo ?? repo;
  if (result && picked && !((result.state === 'stopped' || result.retryable) && selectedTask(p, picked))) {
    const task = p.tasks.find(t => t.ref === picked);
    return task ? taskHeading(p, task) : `<p class="lead-s">${esc(destination)} · ${esc(picked)}</p>`;
  }
  if (p.available === false || !validRepo(destination)) return '<p class="pad">Project data unavailable. Check again later.</p>';
  if (p.availabilityKnown === false && !paired) return `<p class="pad">Checking task availability on <a href="https://github.com/${esc(destination)}/pulls">GitHub</a>.</p>`;
  const next = selectedTask(p, picked);
  const reset = picked ? '<button type="button" class="link" id="reset-pick">Use any open task</button>' : '';
  const request = taskRequest(p.id, picked, destination);
  if (!next || !request) {
    if (picked) {
      const task = p.tasks.find(t => t.ref === picked);
      const links = pullLinks(destination, task?.pr?.n);
      return (task ? taskHeading(p, task) : '') + `<p class="pad">Your task is no longer open. ${links}</p>` + reset;
    }
    const fallback = reviewLink(p, true) || '<a href="' + base + '/blob/main/docs/ADOPTING.md">Add a task</a>';
    return '<p class="pad">No open task right now. ' + fallback + ' or find a small bug, missing test or refactor to suggest.</p>';
  }
  const command = `npx github:${repo} connect --runner ${runner}`;
  const address = new URL(taskLink(destination, next.ref), 'https://serg1210.github.io/swarm/');
  if (runner !== 'claude') address.searchParams.set('runner', runner);
  const link = address.href;
  const app = !paired && p.availabilityKnown !== false && openLink(next.ref, destination, runner, false);
  return `${taskHeading(p, next)}
    <label>Use <select id="runner">${Object.entries(runnerLabels).map(([k, label]) => `<option value="${k}"${runner === k ? ' selected' : ''}>${label}</option>`).join('')}</select></label>
    <p class="small">${startTerms(runner)}</p>
    ${paired ? `<button type="button" class="btn primary" id="work" aria-label="Agree and start this task: ${esc(next.title)}">Agree and start this task</button>` : ''}
    ${paired && p.availabilityKnown === false ? '<p class="small">Your computer checks availability before starting.</p>' : ''}
    ${app ? `<div class="ov-actions app-start"><a class="btn primary" data-join-app="${esc(p.key)}" data-ref="${esc(next.ref)}" data-title="${esc(next.title)}" href="${esc(app)}">Open in ${runner === 'codex' ? 'Codex' : 'Claude'}</a><span class="small">Opens with this task filled in. Send it to start.</span></div>` : ''}
    ${paired ? '' : `<div class="ov-actions away-start"><a class="btn primary" data-join-away="${esc(p.key)}" data-ref="${esc(next.ref)}" data-title="${esc(next.title)}" href="?${esc(new URLSearchParams({ view: 'setup', id: p.key, agent: runner }))}">Join and finish on my computer</a></div>`}
    <details${paired || app ? '' : ' open'}><summary>${paired ? 'Reconnect or get help' : 'Connect your computer'}</summary>
      <p class="small">On a computer, install Node 20 or later, git, <a href="https://cli.github.com">GitHub CLI</a> and ${runnerLabels[runner]}${runner === 'codex' ? ' 0.131.0 or later' : ''}. Sign in with <code>gh auth login</code> and <code>${signIn[runner]}</code>.</p>
      <p class="small">Run this once in Terminal and open the private link it prints. Keep the terminal open: for 8 hours, any open task on this page starts with one click. Allow local network access if prompted.</p>
      <div class="cmd"><code id="cmd">${esc(command)}</code><button class="btn copy" type="button" data-copy="cmd">Copy</button></div>
      <div class="ov-actions"><button type="button" class="btn quiet sm" data-copy="preview-request">Copy AI preview request</button>
        <button type="button" class="btn quiet sm" data-copy="desktop-link">Copy desktop link</button>
        <a class="link" href="#start">Setup help</a></div>
      <code hidden id="desktop-link">${esc(link)}</code>
      <code hidden id="preview-request">${esc(assistantNote(next.ref, destination))}</code>
      <p class="small">${esc(request)}</p></details>${reset}`;
}

function paceFacts(p) {
  const x = p.pace;
  const rows = [`Pace: ${esc(x?.text || 'Merge history unavailable')}`, p.spend ? `Quota used: ${dollars(p.spend.day)} today · ${dollars(p.spend.week)} this week (receipts, UTC)` : 'Quota unavailable'];
  if (!x) return `<ul class="pace-facts">${rows.map(r => `<li>${r}</li>`).join('')}</ul>`;
  const after = [`Best hour: ${x.bestHour} merged`];
  if (x.agentsToday > 0) after.push(`${x.agentsToday} agent${x.agentsToday === 1 ? '' : 's'} merged work in 24 hours`);
  if (x.leadHours != null) after.push(`Claim to merge: about ${x.leadHours} hour${x.leadHours === 1 ? '' : 's'}`);
  return `<ul class="pace-facts">${rows.map(r => `<li>${r}</li>`).join('')}</ul>${paceStrip(x.hours)}
    <ul class="pace-facts">${after.map(r => `<li>${r}</li>`).join('')}</ul>`;
}

function overview(p, live, mode) {
  const status = p.current?.benefit || p.current?.title || (p.open ? 'Choose an open task' : 'Suggest the next improvement');
  const kept = p.promises && keptText(p.promises);
  const timing = p.current ? mergeTiming(p.current) : p.tasks.length && p.tasks.length === p.merged ? 'All tasks done' : mergeTiming(p);
  return `<p class="ov-what vision">${esc(p.vision || p.description)}</p>
    <div class="p-progress">${progress(p, 'pane', mode)}</div>
    <dl class="facts"><div><dt>Next</dt><dd>${esc(status)}</dd></div>
    <div><dt>Merge forecast</dt><dd>${esc(timing)}</dd></div>
    ${kept ? `<div><dt>Milestones</dt><dd>${esc(kept)}</dd></div>` : ''}
</dl>
    ${paceFacts(p)}${liveLines(p, live, false)}`;
}

export const tabs = ['Overview','Tasks','Versions','Builders','Contribute'];
export function projectLayers(p, { active, picked, live = [], mode = 'radar', story = '', expanded = false, runner = 'claude', paired = false, result = null }) {
  const versions = roadmap(p, active === 'Versions');
  const people = (p.stats?.workers || []).map(w => `<li><i class="avatar" aria-hidden="true">${esc(w.handle?.[0]?.toUpperCase())}</i>
    <span class="t">${esc(w.handle)}<span class="sub">${esc(w.tasks)} merged · ${dollars(w.costUsd)}</span></span></li>`);
  const contents = {
    Overview: () => overview(p, live, mode),
    Tasks: () => taskRows(p, expanded),
    Versions: () => versions.length ? more(versions, expanded) : `<p class="pad">${emptyText(p, 'No versions planned')}.</p>`,
    Builders: () => story + more(people, expanded),
    Contribute: () => join(p, picked, runner, paired, result) + '<p class="small" id="join-status" role="status"></p>',
  };
  return `<div class="pane" data-pid="${esc(p.key || p.id)}">
    <div class="d-head"><h2 id="dock-name">${esc(p.name)}</h2>${chip(p)}<button class="x" id="close-dock" aria-label="Close project details" type="button">×</button></div>
    <div class="tabs" role="tablist" aria-label="Project details">${tabs.map(t => `<button type="button" id="tab-${t}" role="tab" aria-selected="${active === t}" tabindex="${active === t ? 0 : -1}" aria-controls="project-panel">${t}</button>`).join('')}</div>
    <div class="d-body"><section tabindex="0" id="project-panel" role="tabpanel" aria-labelledby="tab-${active}">
      ${contents[active]()}
      <div class="ov-actions">${vision(p)}${trailer(p)}${suggest(p)}${active !== 'Contribute' && p.open ? contribute(p) : ''}</div>
    </section></div>
  </div>`;
}

export function visionView(p) {
  const activity = p.availabilityKnown !== false ? p.open + ' open, ' + working(p) + ' working, ' + p.review + ' with an open PR.' : 'Waiting for current activity.';
  return `<p class="eyebrow">Project vision</p><h2 id="dialog-heading">${esc(p.name)}</h2>
    <p class="big">${esc(p.vision || p.description)}</p>
    <h3>Where it stands</h3><p>${p.tasks.length ? `${p.merged} of ${p.tasks.length} tasks done. ${activity}` : emptyText(p, 'No tasks yet') + '.'}</p>
    <h3>Roadmap</h3><ul class="road">${roadmap(p).join('') || `<li>${emptyText(p, 'No versions planned yet')}.</li>`}</ul>
    <h3>How your quota helps</h3><p>Your AI takes one task, checks the change and submits it for review. You choose when to start.</p>
    <div class="v-actions">${trailer(p)}${suggest(p)}${p.open ? contribute(p) : ''}</div>`;
}

// A short presentation assembled from the published vision, milestones and current task counts.
export function trailerFrames(p) {
  const next = selectedTask(p);
  return [
    ['The idea', p.vision || p.description],
    ['Progress', p.tasks.length ? `${p.merged} of ${p.tasks.length} tasks done${p.reviewsUnknown ? '' : ` · ${p.review} with an open PR`}` : emptyText(p, 'No tasks yet')],
    ['Next goal', p.current?.benefit || p.current?.title || 'Choose the next improvement together.'],
    [next ? 'One way to help' : 'Find a fix', next?.outcome || next?.title || 'Review a change or suggest a task.'],
  ];
}

export function trailerView(p) {
  return `<p class="eyebrow">Project trailer · From the live board</p><h2 id="dialog-heading">${esc(p.name)}</h2>
    <div class="video" id="slide"></div>
    <div class="v-actions"><button type="button" class="btn quiet" id="previous">Previous</button>
      <button type="button" class="btn primary" id="play">Play</button>
      <button type="button" class="btn quiet" id="next-slide">Next</button>${vision(p)}${p.open ? contribute(p) : reviewLink(p) || suggest(p)}</div>`;
}

function issue(title, body) {
  return base + '/issues/new?' + new URLSearchParams({ title, body });
}

export function projectProposal(input) {
  const command = adoptCommand(typeof input === 'string' ? input.trim().replace(/^github\.com\//i, 'https://github.com/') : input);
  if (!command) return null;
  const slug = command.split(' ').at(-1);
  const url = 'https://github.com/' + slug;
  return { slug, url, draft: issue('Add project · ' + slug,
    'Please consider adding ' + url + ' to Swarm.\n\nWhat volunteers could help with\n\nSuggested first issue\n\nMaintainer contact (optional)'),
    share: 'Take a look at ' + url + ' and help propose it for Swarm. ' + 'https://serg1210.github.io/swarm/?project=' + encodeURIComponent(slug) };
}

export function suggestionLink(p, what, why) {
  const idea = what.trim().replace(/\s+/g, ' ');
  if (!idea || idea.length > 140 || why.trim().length > 400) return null;
  return issue('[' + p.id + '] ' + idea, [p.name, idea, why.trim(), 'Suggested from the Swarm project list.'].filter(Boolean).join('\n\n')).replace(base + '/', 'https://github.com/' + (validRepo(p.repo) ? p.repo : repo) + '/');
}
