import { homeRepo, targetCommand, validRef, validRepo } from './target-command.mjs';
import { taskLink, resolveTarget } from './target-links.mjs';
// A page recommendation only. The CLI checks the live queue before offering a start.
import { responseTarget } from './cards.mjs';

// Retain a stale choice as well. The panel offers an explicit reset if it was taken.
export function recommendedRef(id, state, preview, linked) {
  if (state.selected === id && state.pickedRef) return state.pickedRef;
  const { repo, ref } = linked || { repo: preview?.repo, ref: preview?.preview };
  return validRef(ref) && id === repo + '#' + ref.split('/')[0] ? ref : null;
}

const esc = value => String(value ?? '').replace(/[&<>"']/g, ch =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const rank = size => size === 'S' ? 0 : size === 'M' ? 1 : 2;

// Use only a number from an open GitHub PR. Never put third-party titles, URLs or bodies into the prompt.
export function findWork(projects, otherPulls = [], draw = 0) {
  const tasks = projects.filter(p => (p.repo || homeRepo) === homeRepo).flatMap(p => p.tasks || []);
  const reviews = tasks.filter(t => t.state === 'r').map(t => t.pr).concat(otherPulls)
    .filter(p => Number.isSafeInteger(p?.n) && p.n > 0 && !p.closed && !p.merged && !p.draft);
  const pr = reviews[Math.floor(draw * reviews.length)]?.n;
  const repo = 'https://github.com/' + homeRepo;
  return `<div class="help-work"><h3>Other ways to help</h3>
    <ul class="rows">
      <li><div class="task"><span class="t">${pr ? `<a href="${repo}/pull/${pr}">Read pull request #${pr}</a>` : `<a href="${repo}/pulls">All pull requests</a>`}
        <span class="sub">What might break for someone using Swarm?</span></span>
        ${pr ? `<button type="button" class="btn primary" data-review="${pr}">Copy review request</button>` : ''}</div></li>
      <li><div class="task"><span class="t">Find one bug, missing test or small refactor
        <span class="sub">Your agent drafts a task for you to check. Nothing is posted.</span></span>
        <button type="button" class="btn${pr ? '' : ' primary'}" data-discover>Copy request to find a fix</button></div></li>
    </ul>
    <code data-note hidden></code>
    <p class="links"><a href="#rows">Browse projects</a><a href="#help">Test Swarm on this device</a></p></div>`;
}

// Why a listed task cannot be started, by its state on the board.
const closedReasons = new Map([
  ['w', "is no longer open. Someone's AI is working on it now."],
  ['q', 'is no longer open. It is claimed, with no recent signal.'],
  ['r', 'is no longer open. A pull request for it is open.'],
  ['m', 'is no longer open. It is already done.'],
  ['u', 'is not confirmed as available right now.'],
]);

export const closedReason = task => closedReasons.get(task.state) || 'is no longer open.';

function closedTask(repo, task) {
  const pull = ['m', 'r'].includes(task.state) && pullLinks(repo, task.pr?.n);
  return `<h2>${esc(task.title)}</h2><p>${esc(repo)} · ${esc(task.ref)} ${esc(closedReason(task))}</p><p>${pull ? pull + ' · ' : ''}<a href="?">Find another task</a></p>`;
}

function unavailable(reason) {
  return `<h2>${reason}</h2><p class="links"><a href="?" data-nav>Find another task</a><a href="#help">Test Swarm on this device</a></p>`;
}

export function taskGoal(project, task) {
  const version = project.milestones?.find(ms => ms.tasks?.some(t => t.ref === task.ref));
  if (version?.benefit && version.benefit !== task.outcome) return [version.title || version.id, version.benefit].filter(Boolean).join(': ');
  return task.outcome ? '' : project.description || project.vision || '';
}

export function pullLinks(repo, n) {
  if (!validRepo(repo) || !Number.isSafeInteger(n) || n < 1) return '';
  const url = `https://github.com/${repo}/pull/${n}`;
  return `<a href="${url}">View pull request #${n}</a> <a href="${url}/checks">Checks</a>`;
}

function openTasks(projects) {
  return projects.filter(p => p.available !== false && p.availabilityKnown !== false && validRepo(p.repo || homeRepo)).flatMap(project => (project.tasks || [])
    .filter(t => t.state === 'o' && validRef(t.ref) && t.ref.split('/')[0] === project.id)
    .map(task => ({ project, task })));
}

function choose(open, draw) {
  const best = open.reduce((n, { task }) => Math.min(n, rank(task.size)), Infinity);
  const pool = open.filter(({ task }) => rank(task.size) === best);
  return pool[Math.floor(draw * pool.length)];
}

// Work on the next version comes first, because that is what the project list shows.
function nextVersionOnly(p) {
  const refs = new Set(p.current?.tasks?.map(t => t.ref));
  const tasks = (p.tasks || []).filter(t => t.state === 'o' && refs.has(t.ref));
  return tasks.length ? { ...p, tasks } : p;
}

// Contribute chooses a task without rendering a separate preview card.
export function recommendation(projects, draw) {
  const pick = choose(openTasks(projects.map(nextVersionOnly)), draw);
  return pick ? { repo: pick.project.repo || homeRepo, preview: pick.task.ref } : null;
}

export function firstCard(projects, search = '', draw = 0, otherPulls = []) {
  const refs = new URLSearchParams(search).getAll('task');
  if (refs.length > 1) return unavailable('This link specifies more than one task.');
  if (refs.length && !validRef(refs[0])) return unavailable('This link has an invalid task reference.');

  const entries = projects.map(p => ({ project: p.id, repo: p.repo || homeRepo }));
  const choice = resolveTarget(search, entries);
  if (new URLSearchParams(search).has('projectKey') && !choice) return unavailable('This project is unavailable.');
  const open = openTasks(projects);
  if (choice) {
    const project = projects.find(p => (p.repo || homeRepo) === choice.repo && p.id === choice.ref.split('/')[0]);
    const task = project?.tasks?.find(t => t.ref === choice.ref);
    if (task && task.state !== 'o') {
      const closed = closedTask(choice.repo, task);
      return open.length ? closed : closed + findWork(projects, otherPulls, draw);
    }
  }
  if (!open.length) {
    const reason = refs.length ? 'The linked task is missing or no longer open.' : 'No open tasks. Help find the next one.';
    return `<h2>${reason}</h2>` + findWork(projects, otherPulls, draw);
  }
  let pick;
  if (refs.length) {
    pick = open.find(({ project, task }) => task.ref === choice?.ref && (project.repo || homeRepo) === choice.repo);
    if (!pick) return unavailable('The linked task is missing or no longer open.');
  } else {
    pick = choose(open, draw);
  }

  const { project, task } = pick;
  const repo = project.repo || homeRepo;
  const target = responseTarget(task);
  const goal = taskGoal(project, task);
  const size = task.size === 'S' ? 'Small' : task.size === 'M' ? 'Medium' : task.size === 'L' ? 'Large' : 'Unestimated';
  return `<div class="help-work"><div class="first-meta">
      <span>${esc(project.name || project.id)}, ${size} task</span>
      <a href="${esc(taskLink(repo, task.ref))}">Link to this task</a>
    </div>
    <h2>${esc(task.title)}</h2>
    ${task.outcome ? `<p>${esc(task.outcome)}</p>` : ''}
    ${goal ? `<p>${esc(goal)}</p>` : ''}
    <p class="first-note">${esc(repo)} <code>${esc(task.ref)}</code></p>
    ${target ? `<p>${esc(target)}</p>` : ''}
    <p>Paste the request into Claude Code, Codex or OpenCode to preview this task. You decide whether to spend AI quota on one attempt to make the change and run the project checks.</p>
    <p>If the checks pass, your AI can open a public pull request under your GitHub account. Follow the link it returns to see the review.</p>
    <div class="actions"><button type="button" class="btn primary" id="ask-ai" data-repo="${esc(repo)}" data-preview="${task.ref}">Copy request for my AI</button></div>
    <code data-note hidden></code>
    <details><summary>Terminal preview &amp; requirements</summary>
    <div class="cmd"><code id="c-first">${esc(targetCommand({ repo, ref: task.ref, runner: 'claude' }))}</code>
      <button type="button" data-copy="c-first">Copy preview</button></div>
    <p class="first-note">A separate start command may open a public PR under your name. For Codex or OpenCode, add <code>--runner codex</code> or <code>--runner opencode</code> when you start. <a href="#requirements">What you need</a></p></details></div>`;
}
