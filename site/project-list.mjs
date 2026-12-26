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
  return `<a href="${url}">Read pull request #${n}</a><a href="${url}/checks">Checks</a>`;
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
  (goal.has(t.ref) ? ', next goal' : '');

// The strip keeps the catalog order, including across state changes, unless grouped by state.
export function stripTasks(p, grouped = false) {
  const tasks = grouped ? [...p.tasks].sort((a, b) => order.indexOf(markOf(a)) - order.indexOf(markOf(b))) : p.tasks;
  return { tasks, goal: new Set(p.current?.tasks?.map(t => t.ref)) };
}

// Beyond individual mark widths, show the state mix in each column.
function columns(tasks, goal) {
  const n = Math.min(tasks.length, 144);
  let html = '';
  for (let i = 0; i < n; i++) {
    const start = Math.floor(i * tasks.length / n);
    const end = Math.floor((i + 1) * tasks.length / n);
    const counts = new Map();
    let next = false;
    for (let j = start; j < end; j++) {
      counts.set(markOf(tasks[j]), (counts.get(markOf(tasks[j])) || 0) + 1);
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

// The list and the project page show the same strip. A visitor can inspect every task in both.
function progress(p, group, grouped, pin) {
  const { tasks, goal } = stripTasks(p, grouped);
  if (!tasks.length) return '';
  const id = 'sq-' + group + '-' + (p.key ? esc(p.key) + '-' : '');
  const attrs = 'aria-haspopup="dialog" aria-expanded="false" aria-controls="task-tip" aria-describedby="piece-help"';
  const label = `Tasks in ${esc(p.name)}. Use arrow keys to move.`;
  // Below 24px a mark is too small to press. On a 320px screen that is 12 tasks or more,
  // so from there one slider addresses every task.
  const dense = tasks.length > 11;
  const index = tasks.findIndex(t => t.ref === pin);
  const marker = index < 0 ? '' : `<i class="pin" aria-hidden="true" style="left:${(index + 0.5) * 100 / tasks.length}%"></i>`;
  const pieces = dense ? columns(tasks, goal) +
    `<input type="range" class="scrub" id="${id}cursor" min="0" max="${tasks.length - 1}" value="0" step="1"
      data-ref="${esc(tasks[0].ref)}" aria-label="${label}" aria-valuetext="${esc(taskLabel(tasks[0], goal))}" ${attrs}>`
    : tasks.map((t, i) => `<button type="button" id="${id}${esc(t.ref)}" class="sq ${markOf(t)}${goal.has(t.ref) ? ' v' : ''}" data-ref="${esc(t.ref)}" tabindex="${i ? -1 : 0}" aria-label="${esc(taskLabel(t, goal))}" ${attrs}></button>`).join('');
  return `<div class="bar-sq${dense ? ' dense' : ''}" role="group" aria-label="${label}">${pieces}${marker}</div>`;
}

function doneText(p) {
  const manual = p.tasks.filter(t => t.state === 'm' && t.deliveredBy === 'maintainer' && !t.pr).length;
  if (p.tasks.some(t => t.state === 'u')) return 'Checking tasks';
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
  return `<${ticker ? 'p' : 'li'} class="ev" data-line="${esc(key)}"><span>${who} is working on ${esc(label)}<span class="sub">${esc(e.status)}${step}</span></span>
    <time aria-live="off" title="Time since the last update" datetime="${at}" data-at="${at}"></time></${ticker ? 'p' : 'li'}>`;
}

const action = (p, kind, label, style = 'link') =>
  `<button type="button" class="${style}" data-action="${kind}" data-pid="${esc(p.key || p.id)}">${label}</button>`;
const suggest = p => action(p, 'suggest', 'Suggest a task');
const oneLine = p => p.repo && p.repo !== repo ? p.repo : ({ __proto__: null, core: 'Turn spare AI quota into tested open-source changes.', gtm: 'Help people discover Swarm with clear, verified examples.' })[p.id] || p.description || p.vision;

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
  const done = !p.tasks.length ? emptyText(p, 'No tasks yet') : p.tasks.some(t => t.state === 'u') ? 'Checking tasks'
    : p.merged === p.tasks.length ? `All ${p.merged} done` : `${p.merged} of ${p.tasks.length} done`;
  return `<span>${done}</span><span>${paceLine(p)}</span>`;
}

const stateSlugs = { w: 'in-progress', r: 'in-review' };
// Each count opens the project on the tasks it counts.
function count(p, n, state, known) {
  if (!known) return '<span class="zero" title="Not confirmed">—</span>';
  if (!n) return '<span class="zero">0</span>';
  const slug = stateSlugs[state];
  return `<a id="count-${state}-${esc(p.key || p.id)}" href="${esc(projectLink(p) + (slug ? '&state=' + slug : ''))}" data-pid="${esc(p.key || p.id)}" data-show="${state}"
    aria-label="${n} ${stateNames[state].toLowerCase()} in ${esc(p.name)}">${n}</a>`;
}

// Phones have no column headings, so each count carries its own name and color.
const key = (name, state) => `<span class="key">${state ? `<i class="sw ${state}" aria-hidden="true"></i>` : ''}${name}</span>`;

// The whole row opens the project, where the next task and the connect command are.
export function projectCard(p, { grouped = false } = {}) {
  const id = esc(p.key || p.id);
  return `<tr class="prow" data-pid="${id}">
    <td class="c-who"><a class="pname" id="row-${id}" href="${esc(projectLink(p))}" data-pid="${id}">${esc(p.name)}</a><span class="desc">${esc(oneLine(p))}</span></td>
    <td class="c-strip">${progress(p, 'row', grouped)}<span class="cap">${caption(p)}</span></td>
    <td class="n">${key('Open', 'o')}${count(p, p.open, 'o', p.available !== false && p.availabilityKnown !== false)}</td>
    <td class="n w">${key('In progress', 'w')}${count(p, working(p), 'w', !p.offline)}</td>
    <td class="n">${key('In review', 'r')}${count(p, p.review, 'r', !p.reviewsUnknown)}</td>
    <td class="n q">${key('Quota')}${p.spend ? dollars(p.spend.week) : '<span class="zero" title="Not measured">—</span>'}</td>
    <td class="go">${chevron}</td></tr>`;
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

// The filter is also the key to the strip's colours. A state with no tasks is left out.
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
      aria-pressed="${t.ref === pin}" title="Mark this task in the progress strip" aria-label="Highlight ${esc(t.title)} in the progress strip">Highlight</button></li>` : `<li>${row}</li>`;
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
  const forecast = known ? 'All merged ' + forecastText(ms.forecast) : '';
  return [forecast, line].filter(Boolean).join(', ');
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

const roadmap = p => [...(p.milestones || [])].sort((a, b) => priority(p, a) - priority(p, b)).map((ms, index) => {
  const stage = typeof ms.stage === 'string' && Object.hasOwn(stages, ms.stage) ? stages[ms.stage] + ' ' : '';
  const details = [ms.benefit ? esc(ms.benefit) : '', esc(mergeTiming(ms)), effortLine(ms), ...deliveryLines(ms)].filter(Boolean);
  return `<li><span class="task version"><span class="t"><b>${esc(stage)}${esc(ms.title)}</b>
      ${details.map(text => `<span class="sub">${text}</span>`).join('')}
      ${checklistControl(ms, index)}</span>
    <span class="meta">${ms.id === p.current?.id ? 'Next goal, ' : ''}${esc(ms.done)} of ${esc(ms.total)} tasks done</span></span></li>`;
});

function reviewLink(p) {
  if (!validRepo(p.repo ?? repo) || p.availabilityKnown === false || p.available === false || p.reviewsUnknown) return '';
  const pr = p.tasks.find(t => t.state === 'r' && !t.pr?.draft && !t.pr?.merged && !t.pr?.closed &&
    Number.isSafeInteger(t.pr?.n) && t.pr.n > 0)?.pr;
  return pr ? '<a href="https://github.com/' + (p.repo || repo) + '/pull/' + pr.n + '">Read pull request #' + pr.n + '</a>' : '';
}

function taskHeading(p, task) {
  const target = task.state === 'o' && responseTarget(task);
  return `<h2 class="task-title">${esc(task.title)}</h2>
    ${[task.outcome, taskGoal(p, task), target].filter(Boolean).map(text => `<p class="outcome">${esc(text)}</p>`).join('')}
    <p class="task-meta">${sizeNames[task.size] ? `<span>${sizeNames[task.size]} task</span>` : ''}<code>${esc(task.ref)}</code></p>`;
}

const connectHelp = 'Sign in to the GitHub CLI and your agent first. Keep the terminal open: for 8 hours, any open task on this page starts with one click. Allow local network access if your browser asks.';

// The next task, the agent that will do it, and the one command that connects this computer.
function join(p, picked, runner, paired, result, checked, { chosen = Boolean(picked), others = [], draw = 0 } = {}) {
  const destination = p.repo ?? repo;
  if (result && picked && !((result.state === 'stopped' || result.retryable) && selectedTask(p, picked))) {
    const task = p.tasks.find(t => t.ref === picked);
    return task ? taskHeading(p, task) : '';
  }
  if (p.available === false || !validRepo(destination)) return '<p>Project data unavailable. Check again later.</p>';
  const next = selectedTask(p, picked);
  const command = `npx github:${repo} connect --runner ${runner}`;
  const copy = style => `<div class="cmd"><code id="cmd">${esc(command)}</code><button class="btn ${style}" type="button" data-copy="cmd">Copy command</button></div>`;
  const connect = `<span class="label">Run this on your computer, then open the link it prints
      <button class="info" type="button" aria-label="About connecting your computer" data-info="${esc(connectHelp)}" data-side="top" aria-haspopup="dialog" aria-controls="task-tip" aria-expanded="false">i</button></span>`;
  const agent = `<div class="field"><span class="label" id="runner-label">Agent</span>
      <div class="seg plain" role="group" aria-labelledby="runner-label" id="runner">${Object.entries(runnerLabels).map(([k, label]) =>
        `<button type="button" data-runner="${k}" aria-pressed="${runner === k}">${label}</button>`).join('')}</div></div>`;
  if (p.availabilityKnown === false && !(paired && next)) {
    // A snapshot never offers a task GitHub has not confirmed. Connecting needs no task, so it stays available.
    if (checked && !paired && !picked) return `<h2 class="task-title">Connect your computer</h2>${agent}<div class="field">${connect}${copy('primary')}</div>`;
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
  return `${taskHeading(p, next)}${agent}
    ${paired ? `<button type="button" class="btn primary" id="work" aria-label="Agree and start this task: ${esc(next.title)}">Agree and start this task</button>
      ${p.availabilityKnown === false ? '<p class="consent">Your computer checks that the task is open before it starts.</p>' : ''}`
      : `<div class="field">${connect}${copy('primary')}</div>`}
    <p class="consent">${runner === 'opencode' ? 'OpenCode bills your provider for one attempt, stopped at your budget for one attempt (default $3.00).' : 'Your agent makes one attempt and runs the project’s checks.'} It may publish a fork, a task claim,
    progress updates and a pull request under your GitHub account.</p>
    ${paired ? `<details><summary>Connect again</summary><div class="field">${connect}${copy('')}</div></details>` : ''}
    <p class="links"><button type="button" class="link" data-copy="preview-request">Copy request for your agent</button>
      <button type="button" class="link" data-copy="c-first">Copy preview command</button>
      <button type="button" class="link" data-copy="desktop-link">Copy link to this task</button>
      ${chosen ? '<button type="button" class="link" id="reset-pick">Use any open task</button>' : ''}
      <a href="?view=setup" data-nav>Setup help</a></p>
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
  const facts = [['Vision', p.vision || p.description], ['Next goal', goal], ['Forecast', timing],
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
    ['Next goal', p.current?.benefit || p.current?.title || 'Choose the next improvement together.'],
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
  pin = null, grouped = false, chosen, others, draw }) {
  const slug = validRepo(p.repo) ? p.repo.toLowerCase() : '';
  const upstream = slug && slug !== repo && Number.isSafeInteger(p.repoId) && p.repoId > 0
    ? `<p class="links"><a href="?project=${encodeURIComponent(slug)}&amp;repositoryId=${p.repoId}" data-repository="${esc(slug)}" data-repo-id="${p.repoId}">Browse issues and pull requests in ${esc(p.repo)}</a></p>` : '';
  const people = (p.stats?.workers || []).map(w => `<li><span class="task"><span class="t">${esc(w.handle)}</span>
    <span class="meta">${plural(Number(w.tasks) || 0, 'task')} merged, ${dollars(w.costUsd)} of quota</span></span></li>`);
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
    : !p.tasks.length && !p.milestones?.length ? `<section class="start">${join(start, picked, runner, paired, result, checked, { chosen, others, draw })}</section>${tab === 'Overview' ? overview(p) : `<p class="links">${suggest(p)}</p>`}`
    : `<section class="start" id="start-task" aria-label="Start a task">${join(start, picked, runner, paired, result, checked, { chosen, others, draw })}
      <p id="join-status" role="status" hidden></p></section>
    <div class="progress">${progress(p, 'page', grouped, marked)}
      <div class="count"><span>${doneText(p)}</span><span>${marked ? action(p, 'clear', 'Clear highlight') : ''}<button type="button" class="link" data-group aria-pressed="${grouped}">${grouped ? 'Show in task order' : 'Group by status'}</button></span></div></div>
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
