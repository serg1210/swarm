import { versionChecklist } from './checklist.mjs';
import { taskLink } from './target-links.mjs';
import { validRepo, runnerLabels } from './target-command.mjs';
// The project list and the project page. All labels from GitHub are text.
import { selectedTask, forecastText } from './cards.mjs';
import { adoptCommand } from './adopt.mjs';
import { dayText, promiseLine } from './promise.mjs';

const repo = 'serg1210/swarm';
const base = 'https://github.com/' + repo;
const esc = s => String(s ?? '').replace(/[&<>"']/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[x]));
const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
// One word per task state on every surface. A quiet claim is still someone's task.
const stateNames = { o: 'Open', w: 'In progress', r: 'In review', m: 'Done', u: 'Not confirmed' };
const shown = t => t.state === 'q' ? 'w' : Object.hasOwn(stateNames, t.state) ? t.state : 'u';
const working = p => p.working + (p.sessions?.length || 0);
export function pullLinks(repo, n) {
  if (!validRepo(repo) || !Number.isSafeInteger(n) || n < 1) return '';
  return `<a href="https://github.com/${repo}/pull/${n}">Read pull request #${n}</a>`;
}

const chevron = '<svg class="chev" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';

// Projects a visitor can start on come first.
export function sortProjects(projects) {
  return [...projects].sort((a, b) => b.open - a.open || String(a.name).localeCompare(String(b.name)));
}

export const projectLink = p => '?' + new URLSearchParams({ projectKey: p.key || repo + '#' + p.id });

function status(p) {
  if (p.available === false) return 'Data unavailable';
  if (p.tasks.some(t => t.state === 'u')) return 'Checking tasks';
  if (p.open) return plural(p.open, 'open task');
  if (working(p)) return working(p) + ' in progress';
  if (p.review) return p.review + ' in review';
  if (p.tasks.some(t => t.state === 'q')) return 'In progress';
  if (!p.tasks.length) return 'No tasks yet';
  return 'All tasks done';
}

const order = 'mrwou';
const taskLabel = t => t.title + ', ' + stateNames[shown(t)];

// Beyond individual mark widths, show the state mix in each column.
function columns(tasks) {
  const n = Math.min(tasks.length, 144);
  let html = '';
  for (let i = 0; i < n; i++) {
    const start = Math.floor(i * tasks.length / n);
    const end = Math.floor((i + 1) * tasks.length / n);
    const counts = new Map();
    for (let j = start; j < end; j++) counts.set(shown(tasks[j]), (counts.get(shown(tasks[j])) || 0) + 1);
    const bands = [...order].filter(s => counts.has(s)).map(s =>
      `<i class="slice ${s}" style="flex:${counts.get(s)}"></i>`).join('');
    html += `<span class="bin" style="flex:${end - start}" aria-hidden="true">${bands}</span>`;
  }
  return html;
}

// The strip keeps the catalog order, including across state changes.
export function selectSlice(input, tasks, index) {
  const task = tasks[index];
  if (!task) return;
  input.value = index;
  input.dataset.ref = task.ref;
  input.setAttribute('aria-valuetext', taskLabel(task));
  input.parentElement.style.setProperty('--cursor', (index + 0.5) * 100 / tasks.length + '%');
}

const doneText = p => `${p.merged} of ${p.tasks.length} tasks done`;

// The list shows the strip as a picture. The project page lets a visitor inspect each task.
function strip(p) {
  if (!p.tasks.length) return '';
  return `<span class="strip" role="img" aria-label="${esc(doneText(p))}">${columns(p.tasks)}</span>`;
}

function progress(p) {
  const { tasks } = p;
  if (!tasks.length) return '';
  const id = 'sq-' + (p.key ? esc(p.key) + '-' : '');
  const attrs = 'aria-haspopup="dialog" aria-expanded="false" aria-controls="task-tip" aria-describedby="piece-help"';
  const label = `Tasks in ${esc(p.name)}. Use arrow keys to move.`;
  // Below 24px a mark is too small to press. On a 320px screen that is 12 tasks or more,
  // so from there one slider addresses every task.
  const dense = tasks.length > 11;
  const pieces = dense ? columns(tasks) +
    `<input type="range" class="scrub" id="${id}cursor" min="0" max="${tasks.length - 1}" value="0" step="1"
      data-ref="${esc(tasks[0].ref)}" aria-label="${label}" aria-valuetext="${esc(taskLabel(tasks[0]))}" ${attrs}>`
    : tasks.map((t, i) => `<button type="button" id="${id}${esc(t.ref)}" class="sq ${shown(t)}" data-ref="${esc(t.ref)}" tabindex="${i ? -1 : 0}" aria-label="${esc(taskLabel(t))}" ${attrs}></button>`).join('');
  return `<div class="bar-sq${dense ? ' dense' : ''}" role="group" aria-label="${label}">${pieces}</div>
    <p class="count">${doneText(p)}</p>`;
}

// One line per agent at work, in the words its own progress comment used.
export function agentLine(e, label) {
  const key = JSON.stringify([e.repo || repo, e.ref, e.key, e.who, e.claimId]);
  const href = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/(issues|pull)\/\d+(#issuecomment-\d+)?$/.test(e.url) && e.url.startsWith('https://github.com/' + (e.repo || repo) + '/') ? e.url : null;
  const who = href ? `<a href="${esc(href)}">${esc(e.who)}</a>` : `<b>${esc(e.who)}</b>`;
  const step = e.step && e.total ? ` <span class="muted">step ${esc(e.step)} of ${esc(e.total)}</span>` : '';
  const at = esc(e.at);
  return `<li class="ev" data-line="${esc(key)}"><span>${who} is working on ${esc(label)}<span class="sub">${esc(e.status)}${step}</span></span>
    <time aria-live="off" title="Time since the last update" datetime="${at}" data-at="${at}"></time></li>`;
}

const action = (p, kind, label, style = 'link') =>
  `<button type="button" class="${style}" data-action="${kind}" data-pid="${esc(p.key || p.id)}">${label}</button>`;
const suggest = p => action(p, 'suggest', 'Suggest a task');
const oneLine = p => p.repo && p.repo !== repo ? p.repo : ({ __proto__: null, core: 'Turn spare AI quota into tested open-source changes.', gtm: 'Help people discover Swarm with clear, verified examples.' })[p.id] || p.description || p.vision;

// The whole row opens the project, where the next task and the connect command are.
export function projectCard(p) {
  const id = esc(p.key || p.id);
  return `<a class="row${p.tasks.length ? '' : ' bare'}" data-pid="${id}" id="row-${id}" href="${esc(projectLink(p))}">
    <span class="who"><b>${esc(p.name)}</b><span>${esc(oneLine(p))}</span></span>
    ${strip(p)}<span class="status${p.open ? ' act' : ''}">${status(p)}</span>${chevron}</a>`;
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
  const present = Object.keys(stateNames).filter(s => p.tasks.some(t => shown(t) === s));
  const active = present.includes(state) ? state : present[0];
  return { active, html: present.length > 1 ? `<div class="seg" role="group" aria-label="Task state">${present.map(s =>
    `<button type="button" data-state="${s}" aria-pressed="${s === active}"><i class="sw ${s}" aria-hidden="true"></i>${stateNames[s]}</button>`).join('')}</div>` : '' };
}

function taskRows(p, state, expanded, live) {
  const filter = stateFilter(p, state);
  const root = 'https://github.com/' + esc(p.repo || repo);
  const status = new Map(live.filter(e => (e.repo || repo) === (p.repo || repo) && !e.direct).map(e => [e.ref, e.status]));
  const rows = p.tasks.filter(t => shown(t) === filter.active).map(t => {
    const n = Number.isSafeInteger(t.pr?.n) && t.pr.n > 0 ? t.pr.n : null;
    const who = t.pr?.who || t.claim?.who || t.receipt?.handle;
    const sub = t.state === 'w' && status.get(t.ref) ? `<span class="sub">${esc(status.get(t.ref))}</span>` : '';
    const meta = `<span class="meta">${who ? esc(who) : ''}${n ? ` #${n}` : ''}</span>`;
    const text = `<span class="t">${esc(t.title)}${sub}</span>`;
    if (t.state === 'o') return `<li><button type="button" class="task" data-task="${esc(t.ref)}">${text}${chevron}</button></li>`;
    if (n) return `<li><a class="task" href="${root}/pull/${n}">${text}${meta}${chevron}</a></li>`;
    return `<li><span class="task">${text}${meta}</span></li>`;
  });
  return filter.html + (rows.length ? more(rows, expanded) : '<p class="empty">No tasks yet.</p>') +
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
  return `<li><span class="task"><span class="t"><b>${esc(stage)}${esc(ms.title)}</b>
      ${details.map(text => `<span class="sub">${text}</span>`).join('')}
      ${checklistControl(ms, index)}</span>
    <span class="meta">${esc(ms.done)} of ${esc(ms.total)} tasks done</span></span></li>`;
});

function reviewLink(p) {
  if (!validRepo(p.repo ?? repo) || p.availabilityKnown === false || p.available === false || p.reviewsUnknown) return '';
  const pr = p.tasks.find(t => t.state === 'r' && !t.pr?.draft && !t.pr?.merged && !t.pr?.closed &&
    Number.isSafeInteger(t.pr?.n) && t.pr.n > 0)?.pr;
  return pr ? '<a href="https://github.com/' + (p.repo || repo) + '/pull/' + pr.n + '">Read pull request #' + pr.n + '</a>' : '';
}

const taskHeading = task => `<h2 class="task-title">${esc(task.title)}</h2>
    ${task.outcome ? `<p class="outcome">${esc(task.outcome)}</p>` : ''}`;

const connectHelp = 'Sign in to the GitHub CLI and your agent first. Keep the terminal open: for 8 hours, any open task on this page starts with one click. Allow local network access if your browser asks.';

// Why a listed task cannot be started, by its state on the board.
const closedReasons = new Map([
  ['w', "is no longer open. Someone's AI is working on it now."],
  ['q', 'is no longer open. It is claimed, with no recent signal.'],
  ['r', 'is no longer open. A pull request for it is open.'],
  ['m', 'is no longer open. It is already done.'],
  ['u', 'is not confirmed as available right now.'],
]);

// The next task, the agent that will do it, and the one command that connects this computer.
function join(p, picked, runner, paired, result, checked) {
  const destination = p.repo ?? repo;
  if (result && picked && !((result.state === 'stopped' || result.retryable) && selectedTask(p, picked))) {
    const task = p.tasks.find(t => t.ref === picked);
    return task ? taskHeading(task) : '';
  }
  if (p.available === false || !validRepo(destination)) return '<p>Project data is unavailable. Check again later.</p>';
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
    if (picked) {
      const task = p.tasks.find(t => t.ref === picked);
      return (task ? taskHeading(task) : '') + `<p>This task ${esc(closedReasons.get(task?.state) || 'is no longer open.')} ${pullLinks(destination, task?.pr?.n)}</p>
        <p class="links"><button type="button" class="link" id="reset-pick">Choose another open task</button></p>`;
    }
    return `<p>No open tasks. ${reviewLink(p)}</p>`;
  }
  const address = new URL(taskLink(destination, next.ref), 'https://serg1210.github.io/swarm/');
  if (runner !== 'claude') address.searchParams.set('runner', runner);
  return `${taskHeading(next)}${agent}
    ${paired ? `<button type="button" class="btn primary" id="work" aria-label="Agree and start this task: ${esc(next.title)}">Agree and start this task</button>
      ${p.availabilityKnown === false ? '<p class="consent">Your computer checks that the task is open before it starts.</p>' : ''}`
      : `<div class="field">${connect}${copy('primary')}</div>`}
    <p class="consent">${runner === 'opencode' ? 'OpenCode bills your provider for one attempt, stopped at your budget for one attempt (default $3.00).' : 'Your agent makes one attempt and runs the project’s checks.'} It may publish a fork, a task claim,
    progress updates and a pull request under your GitHub account.</p>
    ${paired ? `<details><summary>Connect again</summary><div class="field">${connect}${copy('')}</div></details>` : ''}
    <p class="links"><button type="button" class="link" data-copy="desktop-link">Copy link to this task</button></p>
    <code hidden id="desktop-link">${esc(address.href)}</code>`;
}

export const tabs = ['Tasks', 'Versions', 'Contributors'];
export function projectLayers(p, { start = p, active = 'Tasks', state = 'o', picked, live = [], story = '', expanded = false, runner = 'claude', paired = false, result = null, checked = false }) {
  const slug = validRepo(p.repo) ? p.repo.toLowerCase() : '';
  const upstream = slug && slug !== repo && Number.isSafeInteger(p.repoId) && p.repoId > 0
    ? `<p class="links"><a href="?project=${encodeURIComponent(slug)}&amp;repositoryId=${p.repoId}" data-repository="${esc(slug)}" data-repo-id="${p.repoId}">Browse issues and pull requests in ${esc(p.repo)}</a></p>` : '';
  const people = (p.stats?.workers || []).map(w => `<li><span class="task"><span class="t">${esc(w.handle)}</span>
    <span class="meta">${plural(Number(w.tasks) || 0, 'task')} merged</span></span></li>`);
  const contents = {
    Tasks: () => taskRows(p, state, expanded, live),
    Versions: () => { const versions = roadmap(p); return versions.length ? more(versions, expanded) : '<p class="empty">No versions planned.</p>'; },
    Contributors: () => story + (people.length ? more(people, expanded) : story ? '' : '<p class="empty">No merged tasks yet.</p>'),
  };
  const tab = Object.hasOwn(contents, active) ? active : 'Tasks';
  // Tabs and progress appear once there are tasks to show.
  const body = p.available === false ? '<p class="start">Project data is unavailable. Check again later.</p>'
    : !p.tasks.length ? `<p class="start empty">No tasks yet.</p><p class="links">${suggest(p)}</p>`
    : `<section class="start" id="start-task" aria-label="Start a task">${join(start, picked, runner, paired, result, checked)}
      <p id="join-status" role="status" hidden></p></section>
    <div class="progress">${progress(p)}</div>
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
