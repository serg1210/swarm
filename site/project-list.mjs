import { versionChecklist } from './checklist.mjs';
import { taskLink } from './target-links.mjs';
import { validRepo, runnerLabels, targetCommand } from './target-command.mjs';
// The project list and the project page. All labels from GitHub are text.
import { selectedTask, forecastText, responseTarget } from './cards.mjs';
import { adoptCommand } from './adopt.mjs';
import { assistantNote } from './help.mjs';
import { dayText, keptText, promiseLine } from './promise.mjs';
import { closedReason, findWork, taskGoal } from './first.mjs';

const repo = 'serg1210/swarm';
const base = 'https://github.com/' + repo;
const esc = s => String(s ?? '').replace(/[&<>"']/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[x]));
const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
const dollars = value => '$' + (Number.isFinite(value) ? value : 0).toFixed(2);
// One word per task state on every surface. A quiet claim is still someone's task, with its own mark.
const stateNames = { o: 'Open', w: 'In progress', r: 'In review', m: 'Done', u: 'Not confirmed' };
const markOf = t => t.state === 'q' || Object.hasOwn(stateNames, t.state) ? t.state : 'u';
const shown = t => markOf(t) === 'q' ? 'w' : markOf(t);
const sizeNames = { S: 'Small', M: 'Medium', L: 'Large' };
const working = p => p.working + (p.sessions?.length || 0);
export function pullLinks(repo, n) {
  if (!validRepo(repo) || !Number.isSafeInteger(n) || n < 1) return '';
  const url = `https://github.com/${repo}/pull/${n}`;
  return `<a href="${url}">Read pull request #${n}</a> <a class="checks" href="${url}/checks">Checks</a>`;
}

const chevron = '<svg class="chev" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';

const values = {
  name: p => p.name, progress: p => p.tasks.length ? p.merged / p.tasks.length : 0, open: p => p.open,
  working, review: p => p.review, quota: p => p.spend?.week || 0,
};
export const sortKeys = Object.keys(values);
// Projects a visitor can start on come first unless they choose another column.
export function sortProjects(projects, key = 'open', direction = 'descending') {
  const value = Object.hasOwn(values, key) ? values[key] : values.open;
  const sign = direction === 'ascending' ? 1 : -1;
  const compare = (a, b) => key === 'name' ? String(value(a)).localeCompare(String(value(b))) : value(a) - value(b);
  return [...projects].sort((a, b) => sign * compare(a, b) || b.open - a.open ||
    String(a.name).localeCompare(String(b.name)));
}

export const projectLink = p => '?' + new URLSearchParams({ projectKey: p.key || repo + '#' + p.id });

const order = 'mrwqou';
const taskLabel = (t, goal) => t.title + ', ' + stateNames[shown(t)] + (t.state === 'q' ? ', no recent update' : '') +
  (goal.has(t.ref) ? ', next version' : '');

// The map keeps the catalog order, including across state changes, unless grouped by state.
export function stripTasks(p, grouped = false) {
  const tasks = grouped ? [...p.tasks].sort((a, b) => order.indexOf(markOf(a)) - order.indexOf(markOf(b))) : p.tasks;
  return { tasks, goal: new Set(p.current?.tasks?.map(t => t.ref)) };
}

// Draw the map wider than tall, whatever the number of tasks.
export const mapColumns = n => Math.max(3, Math.ceil(Math.sqrt(n * 2.4)));

export function selectSlice(input, strip, index) {
  const { tasks, goal } = strip;
  const task = tasks[index];
  if (!task) return;
  input.value = index;
  input.dataset.ref = task.ref;
  input.setAttribute('aria-valuetext', taskLabel(task, goal));
  input.parentElement.querySelector?.('.at')?.classList.remove('at');
  input.parentElement.children?.[index]?.classList.add('at');
}

// The list and the project page show the same map: one square for each task.
function progress(p, group, grouped, { pin, pick } = {}) {
  const { tasks, goal } = stripTasks(p, grouped);
  if (!tasks.length) return '';
  const id = 'sq-' + group + '-' + (p.key ? esc(p.key) + '-' : '');
  const attrs = 'aria-haspopup="dialog" aria-expanded="false" aria-controls="task-tip" aria-describedby="piece-help"';
  const label = `Tasks in ${esc(p.name)}. Use arrow keys to move.`;
  // Many squares are too small to press one by one, so one slider reaches every task.
  const dense = tasks.length > 11;
  const look = t => `sq ${markOf(t)}${goal.has(t.ref) && t.state !== 'm' ? ' v' : ''}${t.ref === pin ? ' pin' : ''}${t.ref === pick ? ' pick' : ''}`;
  const squares = dense ? tasks.map(t => `<i class="${look(t)}"></i>`).join('') +
    `<input type="range" class="scrub" id="${id}cursor" min="0" max="${tasks.length - 1}" value="0" step="1"
      data-ref="${esc(tasks[0].ref)}" aria-label="${label}" aria-valuetext="${esc(taskLabel(tasks[0], goal))}" ${attrs}>`
    : tasks.map((t, i) => `<button type="button" id="${id}${esc(t.ref)}" class="${look(t)}" data-ref="${esc(t.ref)}" tabindex="${i ? -1 : 0}" aria-label="${esc(taskLabel(t, goal))}" ${attrs}></button>`).join('');
  return `<div class="map${dense ? ' dense' : ''}" style="--cols:${mapColumns(tasks.length)}" role="group" aria-label="${label}">${squares}</div>`;
}

function doneText(p) {
  const manual = p.tasks.filter(t => t.state === 'm' && t.deliveredBy === 'maintainer' && !t.pr).length;
  if (p.tasks.some(t => t.state === 'u')) return plural(p.tasks.length, 'task');
  return `${p.merged} of ${p.tasks.length} tasks done` +
    (manual && p.pace && p.pace.total + manual === p.merged ? `, ${manual} of them by a maintainer` : '');
}

// One line per agent at work, in the words its own progress comment used. The project list
// rotates the same line in a single row.
export function agentLine(e, label, view = 'feed') {
  const key = JSON.stringify([e.repo || repo, e.ref, e.key, e.who, e.claimId]);
  const href = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/(issues|pull)\/\d+(#issuecomment-\d+)?$/.test(e.url) && e.url.startsWith('https://github.com/' + (e.repo || repo) + '/') ? e.url : null;
  const who = href ? `<a href="${esc(href)}">${esc(e.who)}</a>` : `<b>${esc(e.who)}</b>`;
  const step = e.step && e.total ? ` <span class="muted">step ${esc(e.step)} of ${esc(e.total)}</span>` : '';
  const at = esc(e.at);
  const ticker = view === 'ticker';
  return `<${ticker ? 'p' : 'li'} class="ev" data-line="${esc(key)}"><span>${who} is working on ${esc(label)}${ticker ? '' : `<span class="sub">${esc(e.status)}${step}</span>`}</span>
    <time aria-live="off" title="Time since the last update" datetime="${at}" data-at="${at}"></time></${ticker ? 'p' : 'li'}>`;
}

const action = (p, kind, label, style = 'link') =>
  `<button type="button" class="${style}" data-action="${kind}" data-pid="${esc(p.key || p.id)}">${label}</button>`;
const suggest = p => action(p, 'suggest', 'Suggest a task');
const oneLine = p => p.repo && p.repo !== repo ? p.repo : ({ __proto__: null, core: 'Turn spare AI quota into tested open-source changes.', gtm: 'Help people discover Swarm with clear, verified examples.' })[p.id] || p.description || p.vision;
// A repository that only repeats the project's name says nothing.
const about = p => { const line = oneLine(p); return line?.split('/')[1] === p.name ? p.description || p.vision || '' : line; };

// Counts only: see docs/PACE.md. The last merge time ticks on the page between refreshes.
function paceLine(p) {
  const x = p.pace;
  if (!x?.total) return '';
  const last = p.lastMergeAt ? `<time data-ago="${esc(p.lastMergeAt)}">${esc(x.lastText)}</time>` : esc(x.lastText);
  return x.hour ? `<b>${x.hour}</b> merged in the last hour` : `last merge <b>${last}</b>`;
}

// An empty list from a project that could not be read says nothing about its tasks or versions.
const emptyText = (p, text) => p.available === false && !p.tasks.length ? 'Project data unavailable' : text;

function caption(p) {
  if (p.available === false && p.tasks.length) return `<span>${p.merged} of ${p.tasks.length} done</span><span>Data unavailable</span>`;
  const done = !p.tasks.length ? emptyText(p, 'No tasks yet') : p.tasks.some(t => t.state === 'u') ? plural(p.tasks.length, 'task')
    : p.merged === p.tasks.length ? `All ${p.merged} done` : `${p.merged} of ${p.tasks.length} done`;
  return `<span>${p.merged && !p.tasks.some(t => t.state === 'u') ? '<i class="sw" aria-hidden="true"></i>' : ''}${done}</span>`;
}

const stateSlugs = { w: 'in-progress', r: 'in-review' };
// Each count names a color in the map and opens the project on those tasks. A zero needs no mention.
function count(p, n, state, known, group) {
  const name = stateNames[state].toLowerCase(), swatch = `<i class="sw ${state}" aria-hidden="true"></i>`;
  if (!known) return `<span title="Not confirmed">${swatch}— ${name}</span>`;
  if (!n) return '';
  const slug = stateSlugs[state];
  return `<a id="count-${group}${state}-${esc(p.key || p.id)}" href="${esc(projectLink(p) + (slug ? '&state=' + slug : ''))}" data-pid="${esc(p.key || p.id)}" data-show="${state}"
    aria-label="${n} ${name} in ${esc(p.name)}">${swatch}${n} ${name}</a>`;
}
// Work without a task has no square, so it is listed under In progress and not counted here.
const counts = (p, group = '') => {
  if (p.available === false || (p.availabilityKnown === false && p.offline && p.reviewsUnknown)) return '';
  const text = `${count(p, p.open, 'o', p.availabilityKnown !== false, group)}${
  count(p, p.working, 'w', !p.offline, group)}${count(p, p.review, 'r', !p.reviewsUnknown, group)}`;
  return text && `<p class="counts">${text}</p>`;
};

export const logo = runner => Object.hasOwn(runnerLabels, runner || '') ? `<svg class="logo" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><use href="#logo-${runner}"/></svg>` : '';

// What the project builds next, how far it is, and when the last two weeks of merges say it will be done.
function nextVersion(p) {
  const v = p.current;
  if (!v) return '';
  const expected = v.forecast?.likely > 0 ? `<p>Expected ${esc(v.forecast.likelyText)}</p>` : '';
  return `<p class="next"><i class="sw o v" aria-hidden="true"></i><b>${esc(v.title)}</b> <span>${esc(v.done)} of ${esc(v.total)} done</span></p>${expected}${v.benefit ? `<p class="benefit">${esc(v.benefit)}</p>` : ''}`;
}

// The whole row opens the project. Its button starts or prepares the task it names.
export function projectCard(p, { grouped = false, runner = 'claude', ref = null, connected = false, primary = false } = {}) {
  const id = esc(p.key || p.id);
  const task = ref && p.tasks.find(t => t.ref === ref);
  const start = p.available === false ? ''
    : task ? `<button type="button" class="btn go${primary ? ' primary' : ''}"${primary ? ' id="pick-task"' : ''} data-contribute="${esc(ref)}" data-pid="${id}"
        aria-label="Contribute to ${esc(p.name)} with ${runnerLabels[runner]}: ${esc(task.title)}">${logo(runner)}Contribute</button>`
    // Until GitHub confirms a task, the button opens the project and the task is chosen there.
    : p.availabilityKnown === false && p.tasks.some(t => t.state === 'u') ? `<button type="button" class="btn go${primary ? ' primary' : ''}"${primary ? ' id="pick-task"' : ''} data-contribute="" data-pid="${id}"
        aria-label="Contribute to ${esc(p.name)} with ${runnerLabels[runner]}">${logo(runner)}Contribute</button>`
    : `<button type="button" class="btn go" data-action="suggest" data-pid="${id}">Suggest a task</button>`;
  const v = p.available === false ? null : p.current, pace = paceLine(p);
  const quota = p.spend?.week ? ` title="${dollars(p.spend.week)} of quota this week"` : '';
  const known = !p.tasks.some(t => t.state === 'u');
  const progressText = [known && `${esc(v?.done)} of ${esc(v?.total)} done`, v?.forecast?.likely > 0 && `expected ${esc(v.forecast.likelyText)}`].filter(Boolean).join(', ');
  return `<tr class="prow" data-pid="${id}">
    <td class="c-map">${progress(p, 'row', grouped, { pick: ref })}</td>
    <td class="c-who"><a class="pname" id="row-${id}" href="${esc(projectLink(p))}" data-pid="${id}">${esc(p.name)}${chevron}</a>
      <span class="desc">${connected && task ? 'Next task: ' + esc(task.title) : esc(about(p))}</span></td>
    <td class="c-next">${v ? `<p class="next"><i class="sw o v" aria-hidden="true"></i><b>${esc(v.title)}</b></p>${v.benefit ? `<p class="benefit">${esc(v.benefit)}</p>` : ''}${progressText ? `<p class="due">${progressText}</p>` : ''}` : ''}</td>
    <td class="c-facts"><span class="cap">${caption(p)}</span>${counts(p)}${pace || quota ? `<p class="pace"${quota}>${pace}</p>` : ''}</td>
    <td class="c-go">${start}</td></tr>`;
}

export function taskRequest(project, ref, destination = repo) {
  if (!validRepo(destination)) return null;
  if (!/^[a-z0-9][a-z0-9-]*$/.test(project)) return null;
  const target = destination + '#' + project;
  if (!ref) return 'Do one Swarm task for ' + target + '.';
  if (typeof ref !== 'string' || !ref.startsWith(project + '/') || !/^[a-z0-9-]+\/[a-z0-9][a-z0-9-]*$/.test(ref)) return null;
  return 'Do only Swarm task ' + ref + ' for ' + target + '. If it is unavailable, stop.';
}

function more(items, expanded, limit = 8) {
  const hidden = items.length - limit;
  const toggle = hidden > 0 ? `<button class="link" id="show-more" type="button" aria-expanded="${expanded}">${expanded ? 'Show fewer' : 'Show ' + hidden + ' more'}</button>` : '';
  return `<ul class="rows">${items.slice(0, expanded ? items.length : limit).join('')}</ul>${toggle}`;
}

// The filter is also the key to the map's colors. A state with no tasks is left out.
function stateFilter(p, state) {
  const present = Object.keys(stateNames).filter(s => p.tasks.some(t => shown(t) === s) || (s === 'w' && p.sessions?.length));
  const active = present.includes(state) ? state : present[0];
  return { active, html: present.length > 1 ? `<div class="seg" role="group" aria-label="Task state">${present.map(s =>
    `<button type="button" data-state="${s}" aria-pressed="${s === active}"><i class="sw ${s}" aria-hidden="true"></i>${stateNames[s]}</button>`).join('')}</div>` : '' };
}

// Where a task stands, under its title. The filter above already names the state.
function taskNote(t, live) {
  if (t.state === 'q') return 'No recent update';
  if (t.state === 'w' && live) return esc(live.status) + (live.step && live.total ? `, step ${esc(live.step)} of ${esc(live.total)}` : '');
  if (t.state !== 'r') return '';
  return [t.pr?.draft ? 'Draft' : '', t.checkPR ? `@${esc(t.reviewer)} aimed to respond within ${t.reviewHours} hours` : ''].filter(Boolean).join('. ');
}

function taskRows(p, state, expanded, live, pin) {
  const filter = stateFilter(p, state);
  const root = 'https://github.com/' + (p.repo || repo);
  const mine = live.filter(e => (e.repo || repo) === (p.repo || repo));
  const reports = new Map(mine.filter(e => !e.direct).map(e => [e.ref, e]));
  const rows = p.tasks.filter(t => shown(t) === filter.active).map(t => {
    const n = Number.isSafeInteger(t.pr?.n) && t.pr.n > 0 ? t.pr.n : null;
    const who = t.pr?.who || t.claim?.who || t.receipt?.handle;
    const report = reports.get(t.ref);
    const note = taskNote(t, report);
    const text = `<span class="t">${esc(t.title)}${note ? `<span class="sub">${note}</span>` : ''}</span>`;
    if (t.state === 'o') return `<li><button type="button" class="task" data-task="${esc(t.ref)}">${text}<span class="meta">${sizeNames[t.size] || ''}</span>${chevron}</button></li>`;
    const at = report?.at ? `<time title="Time since the last update" data-at="${esc(report.at)}"></time>`
      : t.state === 'r' && t.pr?.created ? `<time title="Pull request opened" data-ago="${esc(t.pr.created)}"></time>`
      : t.claim?.t ? `<time title="Started" data-ago="${esc(t.claim.t)}"></time>` : '';
    const meta = `<span class="meta">${who ? esc(who) : ''}${n ? ` #${n}` : ''}${at ? ' ' + at : ''}</span>`;
    const href = n ? `${root}/pull/${n}` : t.claim?.url?.startsWith(root + '/issues/') ? t.claim.url : null;
    const row = href ? `<a class="task" href="${esc(href)}">${text}${meta}${chevron}</a>` : `<span class="task">${text}${meta}</span>`;
    return 'wqr'.includes(t.state) ? `<li class="locate">${row}<button type="button" class="link" data-pin="${esc(t.ref)}" id="pin-${esc(t.ref)}"
      aria-pressed="${t.ref === pin}" title="Mark this task in the task map" aria-label="Highlight ${esc(t.title)} in the task map">Highlight</button></li>` : `<li>${row}</li>`;
  });
  // An agent can work on the project itself without holding a task.
  if (filter.active === 'w') rows.push(...mine.filter(e => e.direct && e.project === p.id).map(e => agentLine(e, p.name)));
  return filter.html + (rows.length ? more(rows, expanded) : `<p class="empty">${emptyText(p, 'No tasks yet')}.</p>`) +
    `<p class="links">${suggest(p)}</p>`;
}

const stages = { playable: 'Playable', 'vertical-slice': 'Vertical slice', alpha: 'Alpha', beta: 'Beta', '1.0': '1.0' };

function tryLink(value) {
  if (typeof value !== 'string' || !/^https:\/\/[^/\\\s]/i.test(value) || /[\\\s\x00-\x1f\x7f]/.test(value)) return '';
  try {
    const url = new URL(value);
    if (url.username || url.password) return '';
    return `<a href="${esc(value)}" rel="noopener">Try it</a>`;
  } catch {
    return '';
  }
}

// A demo listed by a maintainer is a preview. Only the delivery record can
// identify a verified public build, and a withdrawal retires both links.
function deliveryLines({ delivery, demo, promise }) {
  if (delivery?.state === 'withdrawn' || (delivery?.expiresAt && !(Date.parse(delivery.expiresAt) > Date.now()))) return ['Public build withdrawn'];
  if (delivery?.state === 'available') {
    const { url, build, verifiedAt } = delivery;
    const link = tryLink(url);
    if (link && typeof build === 'string' && build.trim() && dayText(verifiedAt) && Date.parse(verifiedAt) <= Date.now()) {
      const utc = new Date(verifiedAt).toISOString().slice(0, 16).replace('T', ' ');
      const target = delivery.targetAt || promise?.promiseAt;
      const result = promiseLine({ promiseAt: target, shippedAt: verifiedAt });
      return [`Build ${esc(build)} is available. ${link}`, `Verified <time datetime="${esc(verifiedAt)}">${utc} UTC</time>`,
        result ? `Target ${dayText(target)}, ${esc(result.charAt(0).toLowerCase() + result.slice(1))}` : ''];
    }
  }
  const link = tryLink(demo);
  const target = delivery?.targetAt;
  if (!delivery && !link) return [];
  return ['Public release not confirmed', dayText(target) ? `Release target ${dayText(target)}` : '', link ? `Unverified demo. ${link}` : ''];
}

function effortLine({ complete, effort }) {
  if (complete || !Number.isFinite(effort?.tokens) || effort.tokens <= 0) return '';
  const hours = Number.isFinite(effort.hours) && effort.hours > 0 ? Math.ceil(effort.hours) : null;
  return `About ${effort.tokens.toLocaleString('en-US')} tokens of work left` +
    (hours ? `, ${plural(hours, 'hour')} at recent usage` : '');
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
  const line = ms.promise && promiseLine({ promiseAt: ms.promise.promiseAt, likelyAt })?.replace(' · ', ', ');
  const forecast = known ? 'Expected ' + forecastText(ms.forecast).replace(/^likely /, '') : '';
  return [forecast, line].filter(Boolean).join(', ');
}

// The next version comes first, then the later ones in order, then the finished ones from the newest.
const priority = (p, m) => m.id === p.current?.id ? 0 : m.complete ? 2 : 1;
const byVersion = (p, a, b) => priority(p, a) - priority(p, b) ||
  (a.complete ? -1 : 1) * versionNumber(a).localeCompare(versionNumber(b), 'en', { numeric: true });
function checklistControl(ms, index) {
  const text = !ms.complete && versionChecklist(ms);
  if (!text) return '';
  const id = 'version-checklist-' + index;
  return `<span class="version-copy">
    <button type="button" class="link" data-copy="${id}" aria-label="Copy checklist for ${esc(ms.title)}" aria-controls="${id}">Copy checklist</button>
    <span class="sub" role="status"></span>
    <code id="${id}" hidden>${esc(text)}</code>
  </span>`;
}

// Versions without a number keep the order their project gives them.
const versionNumber = m => /^v(\d+(?:\.\d+)*)\b/.exec(m.title)?.[1] || '';
const roadmap = p => [...(p.milestones || [])].sort((a, b) => byVersion(p, a, b)).map((ms, index) => {
  const stage = typeof ms.stage === 'string' && Object.hasOwn(stages, ms.stage) ? stages[ms.stage] + ' ' : '';
  const details = [ms.benefit ? esc(ms.benefit) : '', esc(mergeTiming(ms)), ms.forecast?.likely > 0 ? '' : effortLine(ms), ...deliveryLines(ms)].filter(Boolean);
  return `<li><span class="task version"><span class="t"><b>${esc(stage)}${esc(ms.title)}</b>
      ${details.map(text => `<span class="sub">${text}</span>`).join('')}
      ${checklistControl(ms, index)}</span>
    <span class="meta">${ms.id === p.current?.id ? 'Next version, ' : ''}${esc(ms.done)} of ${esc(ms.total)} tasks done</span></span></li>`;
});

function reviewLink(p) {
  if (!validRepo(p.repo ?? repo) || p.availabilityKnown === false || p.available === false || p.reviewsUnknown) return '';
  const pr = p.tasks.find(t => t.state === 'r' && !t.pr?.draft && !t.pr?.merged && !t.pr?.closed &&
    Number.isSafeInteger(t.pr?.n) && t.pr.n > 0)?.pr;
  return pr ? '<a href="https://github.com/' + (p.repo || repo) + '/pull/' + pr.n + '">Read pull request #' + pr.n + '</a>' : '';
}

function taskHeading(p, task, action = '') {
  const target = task.state === 'o' && responseTarget(task);
  // The next version is described beside the task map.
  const current = p.current?.benefit && p.current.tasks?.some(t => t.ref === task.ref);
  return `<h2 class="task-title">${esc(task.title)}</h2>
    ${[task.outcome, current ? '' : taskGoal(p, task), target].filter(Boolean).map(text => `<p class="outcome">${esc(text)}</p>`).join('')}
    <p class="task-meta">${sizeNames[task.size] ? `<span>${sizeNames[task.size]} task</span>` : ''}<code>${esc(task.ref)}</code>${action}</p>`;
}

// Where a started task stands. The same colors as the task map.
const steps = ['Sent', 'Claimed', 'Pull request', 'Merged'];
const reached = { waiting: 0, unconfirmed: 0, running: 1, stopped: 1, submitted: 2, closed: 2, merged: 3, verified: 3 };
function runSteps(state) {
  const at = reached[state] ?? 0, done = at === 3;
  const end = { closed: 'Closed', stopped: 'Stopped' }[state];
  return `<ol class="steps">${steps.map((name, i) => `<li${i === at ? ' aria-current="step"' : ''}><i class="sw ${i < at || done ? 'm' : i > at ? 'u' : end ? 'end' : at === 2 ? 'r' : 'w'}" aria-hidden="true"></i>${i === at && end || name}</li>`).join('')}</ol>`;
}

const publishes = 'It may publish a fork, a task claim, progress updates and a pull request under your GitHub account.';
export const openCodeCost = 'OpenCode bills your provider for one attempt, stopped at your budget for one attempt (default $3.00).';
const connectHelp = 'Sign in to your agent first. Keep the terminal open: for 8 hours, any open task on this page starts with one click. Allow local network access if your browser asks. Your agent makes one attempt and runs the project’s checks.';

export const runnerButtons = runner => Object.entries(runnerLabels).map(([k, label]) =>
  `<button type="button" data-runner="${k}" aria-pressed="${runner === k}">${logo(k)}${label}</button>`).join('');

// The next task, the agent that will do it, and the one command that connects this computer.
function join(p, picked, runner, paired, result, checked, { chosen = Boolean(picked), others = [], draw = 0, phone = false, live = [], again = null } = {}) {
  const destination = p.repo ?? repo;
  if (result && picked && !((['stopped', 'closed'].includes(result.state) || result.retryable) && selectedTask(p, picked))) {
    const task = p.tasks.find(t => t.ref === picked);
    if (!task) return '';
    const report = result.state === 'running' && live.find(e => !e.direct && e.ref === picked && (e.repo || repo) === destination);
    const next = again && ['submitted', 'closed', 'merged', 'verified'].includes(result.state)
      ? `<button type="button" class="btn primary again" data-contribute="${esc(again)}" data-pid="${esc(p.key || p.id)}">${logo(runner)}Contribute again</button>` : '';
    const nextTask = next && p.tasks.find(t => t.ref === again);
    return taskHeading(p, task) + runSteps(result.state) + (report ? `<p class="outcome">${esc(report.status)}${report.step && report.total ? `, step ${esc(report.step)} of ${esc(report.total)}` : ''}</p>` : '') +
      `<div class="after-start">${next}<button type="button" class="btn${next || ['waiting', 'unconfirmed', 'running'].includes(result.state) ? '' : ' primary'}" data-copy="invite-link">Copy invitation link</button></div>
      ${['waiting', 'running'].includes(result.state) ? '<p class="needs">You can close this page. To stop your agent, press Ctrl+C in the terminal.</p>' : ''}
      ${nextTask ? `<p class="needs">Next task: ${esc(nextTask.title)}. ${runner === 'opencode' ? openCodeCost + ' ' : ''}${publishes}</p>` : ''}
      <code hidden id="invite-link">https://serg1210.github.io/swarm/${esc(projectLink(p))}</code>`;
  }
  if (p.available === false || !validRepo(destination)) return '<p>Project data unavailable. Check again later.</p>';
  const next = selectedTask(p, picked);
  const command = `npx github:${repo} connect --runner ${runner}`;
  const copy = style => `<div class="cmd"><code id="cmd">${esc(command)}</code><button class="btn ${style}" type="button" data-copy="cmd">Copy command</button></div>`;
  const connect = `<span class="label">Paste this in your terminal, then open the link it prints
      <button class="info" type="button" aria-label="About connecting your computer" data-info="${esc(connectHelp)}" data-side="top" aria-haspopup="dialog" aria-controls="task-tip" aria-expanded="false">i</button></span>`;
  const send = globalThis.navigator?.share ? '<button type="button" class="btn primary phone" id="send-task">Send to your computer</button>'
    : '<button type="button" class="btn primary phone" data-copy="desktop-link">Copy link for your computer</button>';
  const handoff = send + '<p class="needs handoff">Open the link on the computer where your agent runs.</p>';
  const agent = `<div class="field"><span class="sr" id="runner-label">Agent</span>
      <div class="seg plain" role="group" aria-labelledby="runner-label" id="runner">${runnerButtons(runner)}</div></div>`;
  const terminal = style => `<div class="field">${connect}${copy(style)}</div><p class="needs">Needs Node 20, git and the GitHub CLI, signed in.</p>`;
  if (p.availabilityKnown === false && !(paired && next)) {
    // A snapshot never offers a task GitHub has not confirmed. Connecting needs no task, so it stays available.
    if (!paired && !picked) {
      const link = new URL(projectLink(p), 'https://serg1210.github.io/swarm/');
      if (runner !== 'claude') link.searchParams.set('runner', runner);
      return `<h2 class="task-title">Connect your computer</h2>${agent}${phone ? handoff : terminal('primary')}<code hidden id="desktop-link">${esc(link.href)}</code>`;
    }
    return `<p>Checking which tasks are open on <a href="https://github.com/${esc(destination)}/pulls">GitHub</a>.</p>`;
  }
  const request = taskRequest(p.id, picked, destination);
  if (!next || !request) {
    const home = destination.toLowerCase() === repo;
    // Another open task comes first. With none left, offer a review or a small fix instead.
    const help = home && !p.open ? findWork([p], others, draw) : '';
    if (picked) {
      const task = p.tasks.find(t => t.ref === picked);
      return (task ? taskHeading(p, task) : '') + `<p class="closed">${task ? 'This task ' + esc(closedReason(task)) : 'Your task is no longer open.'}</p>
        <p class="links">${task ? pullLinks(destination, task.pr?.n) : ''}<button type="button" class="link" id="reset-pick">Use any open task</button></p>${task ? help : ''}`;
    }
    const review = reviewLink(p);
    return `<h2 class="task-title">No open tasks</h2>
      <p class="outcome">Review a change, or suggest a small bug, missing test or refactor.</p>
      ${review && help ? '' : `<p class="links">${review || `<a href="${base}/blob/main/docs/ADOPTING.md">Add a task</a>`}</p>`}${help}`;
  }
  const address = new URL(taskLink(destination, next.ref), 'https://serg1210.github.io/swarm/');
  if (runner !== 'claude') address.searchParams.set('runner', runner);
  // A phone hands the task to a computer or to an agent in the cloud.
  const start = paired ? `<button type="button" class="btn primary" id="work" aria-label="Contribute to ${esc(p.name)} with ${runnerLabels[runner]}: ${esc(next.title)}">${logo(runner)}Contribute</button>
      ${p.availabilityKnown === false ? '<p class="consent">Your computer checks that the task is open before it starts.</p>' : ''}`
    : phone ? handoff
    : terminal('primary');
  const steps = result ? runSteps(result.state) : '';
  const free = chosen ? '<button type="button" class="link" id="reset-pick">Use any open task</button>' : '';
  return `${taskHeading(p, next, free)}${steps}${agent}
    ${start}
    <p class="consent">${runner === 'opencode' ? openCodeCost : 'Your agent keeps 20% of your quota for you.'} ${publishes}</p>
    <details><summary>Other ways to start</summary>${paired || phone ? terminal('') : ''}
      <p class="links">${phone && !paired ? '' : '<button type="button" class="link" data-copy="desktop-link">Copy link to this task</button>'}
      <button type="button" class="link" data-copy="preview-request">Copy request for your agent</button>
      <button type="button" class="link" data-copy="c-first">Copy preview command</button>
      <a href="?view=setup" data-nav>Setup help</a></p></details>
    <code hidden id="preview-request">${esc(assistantNote(next.ref, destination))}</code>
    <code hidden id="c-first">${esc(targetCommand({ repo: destination, ref: next.ref, runner: 'claude' }))}</code>
    <code hidden id="desktop-link">${esc(address.href)}</code>`;
}

const quotaHelp = 'The measured API value of the quota agents used, from signed receipts, by UTC day. Estimates are left out. It is not a bill.';

function paceFacts(p) {
  const x = p.pace;
  const rows = [`Pace: ${esc(x?.text || 'Merge history unavailable')}`, p.spend
    ? `Quota used: ${dollars(p.spend.day)} today, ${dollars(p.spend.week)} this week <button class="info" type="button" aria-label="About quota used" data-info="${quotaHelp}" data-side="top" aria-haspopup="dialog" aria-controls="task-tip" aria-expanded="false">i</button>`
    : 'Quota unavailable'];
  if (!x) return `<ul class="pace-facts">${rows.map(r => `<li>${r}</li>`).join('')}</ul>`;
  rows.push(`Best hour: ${x.bestHour} merged`);
  if (x.streakHours >= 3) rows.push(`${x.streakHours} hours in a row with a merge`);
  if (x.agentsToday > 0) rows.push(`${plural(x.agentsToday, 'agent')} merged work in 24 hours`);
  if (x.leadHours != null) rows.push(`Claim to merge: about ${plural(x.leadHours, 'hour')}`);
  return `<h3>Tasks merged each hour</h3>${paceStrip(x.hours)}<p class="axis"><span>24 hours ago</span><span>now</span></p>
    <ul class="pace-facts">${rows.map(r => `<li>${r}</li>`).join('')}</ul>`;
}

export function paceStrip(hours = []) {
  const counts = Array.from({ length: 24 }, (_, i) => Math.max(0, Number(hours[i]) || 0));
  const top = Math.max(1, ...counts);
  const bars = counts.map(n => `<i style="height:${Math.round(100 * n / top)}%"></i>`).join('');
  return `<div class="pace-strip" role="img" aria-label="Tasks merged per hour, last 24 hours, oldest first: ${counts.join(', ')}">${bars}</div>`;
}

function overview(p) {
  const goal = p.current?.benefit || p.current?.title || (p.open ? 'Choose an open task' : 'Suggest the next improvement');
  const kept = p.promises && keptText(p.promises);
  const timing = p.tasks.length && p.tasks.length === p.merged ? 'All tasks done' : mergeTiming(p.current || p) || 'Not enough merges yet';
  // The next version and its forecast already stand beside the task map.
  const shown = p.current && p.tasks.length;
  const facts = [['Vision', p.vision || p.description], ['Next version', !(shown && p.current.benefit) && goal], ['Forecast', !(shown && p.current.forecast?.likely > 0) && timing],
    ['Versions', kept && kept.charAt(0).toUpperCase() + kept.slice(1)]].filter(([, text]) => text);
  return `<div class="ov"><div><dl class="facts">${facts.map(([name, text]) => `<div><dt>${name}</dt><dd>${esc(text)}</dd></div>`).join('')}</dl>
      <p class="links">${action(p, 'trailer', 'Watch trailer')}${suggest(p)}</p></div>
    <div>${paceFacts(p)}</div></div>`;
}

// A short presentation assembled from the published vision, versions and current task counts.
export function trailerFrames(p) {
  const next = selectedTask(p);
  return [
    ['The idea', p.vision || p.description || oneLine(p)],
    ['Progress', p.tasks.length ? `${p.merged} of ${p.tasks.length} tasks done${p.reviewsUnknown ? '' : `, ${p.review} in review`}` : emptyText(p, 'No tasks yet')],
    ['Next version', p.current?.benefit || p.current?.title || 'Choose the next improvement together.'],
    [next ? 'One way to help' : 'Find a fix', next?.outcome || next?.title || 'Review a change or suggest a task.'],
  ];
}

export function trailerView(p) {
  return `<h2 id="dialog-heading">${esc(p.name)} trailer</h2>
    <div class="slide" id="slide" aria-live="polite"></div>
    <div class="slide-nav"><button type="button" class="btn" id="previous">Previous</button>
      <button type="button" class="btn primary" id="play">Play</button>
      <button type="button" class="btn" id="next-slide">Next</button></div>`;
}

export const tabs = ['Tasks', 'Overview', 'Versions', 'Contributors'];
export function projectLayers(p, { start = p, active = 'Tasks', state = 'o', picked, live = [], story = '', expanded = false, runner = 'claude', paired = false, result = null, checked = false,
  pin = null, grouped = false, chosen, others, draw, phone, again }) {
  const slug = validRepo(p.repo) ? p.repo.toLowerCase() : '';
  const upstream = slug && slug !== repo && Number.isSafeInteger(p.repoId) && p.repoId > 0
    ? `<p class="links"><a href="?project=${encodeURIComponent(slug)}&amp;repositoryId=${p.repoId}" data-repository="${esc(slug)}" data-repo-id="${p.repoId}">Browse issues and pull requests in ${esc(p.repo)}</a></p>` : '';
  // One person can work from several computers, each with its own key.
  const workers = new Map();
  for (const w of p.stats?.workers || []) {
    const name = String(w.handle).toLowerCase(), sum = workers.get(name) || { handle: w.handle, tasks: 0, costUsd: 0 };
    sum.tasks += Number(w.tasks) || 0;
    sum.costUsd += Number(w.costUsd) || 0;
    workers.set(name, sum);
  }
  const people = [...workers.values()].sort((a, b) => b.tasks - a.tasks).map(w => `<li><span class="task"><span class="t">${esc(w.handle)}</span>
    <span class="meta">${plural(w.tasks, 'task')} merged${w.costUsd > 0 ? `, ${dollars(w.costUsd)} of quota` : ''}</span></span></li>`);
  const marked = p.tasks.some(t => t.ref === pin && 'wqr'.includes(t.state)) ? pin : null;
  const contents = {
    Tasks: () => taskRows(p, state, expanded, live, marked),
    Overview: () => overview(p),
    Versions: () => { const versions = roadmap(p); return versions.length ? more(versions, expanded) : `<p class="empty">${emptyText(p, 'No versions planned')}.</p>`; },
    Contributors: () => story + (people.length ? more(people, expanded) : story ? '' : '<p class="empty">No merged tasks yet.</p>'),
  };
  const tab = Object.hasOwn(contents, active) ? active : 'Tasks';
  // Tabs and progress appear once there are tasks to show.
  const body = p.available === false && !p.tasks.length ? '<p class="start">Project data unavailable. Check again later.</p>'
    : !p.tasks.length && !p.milestones?.length ? `<section class="start">${join(start, picked, runner, paired, result, checked, { chosen, others, draw, phone })}</section>${tab === 'Overview' ? overview(p) : `<p class="links">${suggest(p)}</p>`}`
    : `<div class="lead-row"><section class="start" id="start-task" aria-label="Start a task">${join(start, picked, runner, paired, result, checked, { chosen, others, draw, phone, live, again })}
      <p id="join-status" role="status" hidden></p></section>
    <div class="progress">${progress(p, 'page', grouped, { pin: marked || (result && picked) })}${counts(p, 'page-')}${nextVersion(p)}
      <div class="count"><span>${doneText(p)}</span><span>${marked ? action(p, 'clear', 'Clear highlight') : ''}<button type="button" class="link" data-group aria-pressed="${grouped}">Group by status</button></span></div></div></div>
    <div class="tabs" role="tablist" aria-label="Project">${tabs.map(t => `<button type="button" id="tab-${t}" role="tab" aria-selected="${tab === t}" tabindex="${tab === t ? 0 : -1}" aria-controls="project-panel">${t}</button>`).join('')}</div>
    <section id="project-panel" role="tabpanel" aria-labelledby="tab-${tab}">${contents[tab]()}</section>`;
  return `<div class="pane" data-pid="${esc(p.key || p.id)}">
    <a class="back" href="./" data-nav="projects">${chevron}Projects</a>
    <h1 id="project-name" tabindex="-1">${esc(p.name)}</h1>
    <p class="vision">${esc(oneLine(p))}</p>${upstream}
    ${body}
  </div>`;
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
