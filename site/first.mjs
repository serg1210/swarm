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

const noteField = `<div id="ai-note" hidden>
      <p role="status" id="ai-status"></p>
      <textarea rows="5" aria-label="Request for your AI" id="ai-message" readonly></textarea>
    </div>`;

// Use only a number from an open GitHub PR. Never put third-party titles, URLs or bodies into the prompt.
function findWork(projects, otherPulls, draw, intro) {
  const tasks = projects.filter(p => (p.repo || homeRepo) === homeRepo).flatMap(p => p.tasks || []);
  const reviews = tasks.filter(t => t.state === 'r').map(t => t.pr).concat(otherPulls)
    .filter(p => Number.isSafeInteger(p?.n) && p.n > 0 && !p.closed && !p.merged && !p.draft);
  const pr = reviews[Math.floor(draw * reviews.length)]?.n;
  const repo = 'https://github.com/serg1210/swarm';
  return `${intro}
    <p>${pr ? `<a href="${repo}/pull/${pr}">Review change #${pr}</a>` : `<a href="${repo}/pulls">Browse proposed changes</a>`}.
      What might break for someone using Swarm?</p>
    <p>Or ask your AI to find one bug, missing test or small refactor. Check the idea before anyone starts work.</p>
    <div class="actions">
      ${pr ? `<button type="button" class="primary" data-review="${pr}" aria-controls="ai-note">Copy review request</button>` : ''}
      <button type="button" class="${pr ? '' : 'primary'}" data-discover aria-controls="ai-note">Copy request to find a fix</button>
    </div>
    ${noteField}
    <p><a href="#rows">Browse projects</a> · <a href="#help">Test the board</a></p>`;
}

// Why a listed task cannot be started, by its state on the board.
const closedReasons = new Map([
  ['w', "is no longer open. Someone's AI is working on it now."],
  ['q', 'is no longer open. It is claimed, with no recent signal.'],
  ['r', 'is no longer open. A pull request for it is open.'],
  ['m', 'is no longer open. It is already done.'],
  ['u', 'is not confirmed as available right now.'],
]);

function closedTask(repo, task) {
  const pull = ['m', 'r'].includes(task.state) && pullLinks(repo, task.pr?.n);
  const reason = closedReasons.get(task.state) || 'is no longer open.';
  return `<h2>${esc(task.title)}</h2><p>${esc(repo)} · ${esc(task.ref)} ${esc(reason)}</p><p>${pull ? pull + ' · ' : ''}<a href="?">Find another task</a></p>`;
}

function unavailable(reason) {
  return `<h2>${reason}</h2><a href="?">Find another task</a><p>Or <a href="#help">test Swarm on your device</a> without waiting.</p>`;
}

export function taskGoal(project, task) {
  const version = project.milestones?.find(ms => ms.tasks?.some(t => t.ref === task.ref));
  if (version?.benefit && version.benefit !== task.outcome) return [version.title || version.id, version.benefit].filter(Boolean).join(' · ');
  return task.outcome ? '' : project.description || project.vision || '';
}

export function pullLinks(repo, n) {
  if (!validRepo(repo) || !Number.isSafeInteger(n) || n < 1) return '';
  const url = `https://github.com/${repo}/pull/${n}`;
  return `<a href="${url}">View PR #${n}</a> · <a href="${url}/checks">Checks</a>`;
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

// Contribute chooses the same task without rendering a separate preview card.
export function recommendation(projects, draw) {
  const pick = choose(openTasks(projects), draw);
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
      return open.length ? closed : findWork(projects, otherPulls, draw, closed);
    }
  }
  if (!open.length) {
    const reason = refs.length ? 'The linked task is missing or no longer open.' : 'No open tasks. Help find the next one.';
    return findWork(projects, otherPulls, draw, `<h2>${reason}</h2>`);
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
  return `<div class="first-meta">
      <span>${esc(project.name || project.id)} · ${size} task</span>
      <a href="${esc(taskLink(repo, task.ref))}">Link to this task</a>
    </div>
    <h2>${esc(task.title)}</h2>
    ${task.outcome ? `<p>${esc(task.outcome)}</p>` : ''}
    ${goal ? `<p>${esc(goal)}</p>` : ''}
    <p class="first-note">${esc(repo)} · ${esc(task.ref)}</p>
    ${target ? `<p>${esc(target)}</p>` : ''}
    <p>Paste the request into Claude Code, Codex or OpenCode to preview this task. You decide whether to spend AI quota on one attempt to make the change and run the project checks.</p>
    <p>If the checks pass, your AI can open a public pull request under your GitHub account. Follow the link it returns to see the review.</p>
    <div class="actions"><button type="button" id="ask-ai" data-repo="${esc(repo)}" data-preview="${task.ref}" aria-controls="ai-note">Copy request for my AI</button></div>
    ${noteField}
    <details><summary>Terminal preview &amp; requirements</summary>
    <div class="cmd"><code id="c-first">${esc(targetCommand({ repo, ref: task.ref, runner: 'claude' }))}</code>
      <button type="button" data-copy="c-first">Copy preview</button></div>
    <p class="first-note">A separate start command may open a public PR under your name. For Codex or OpenCode, add <code>--runner codex</code> or <code>--runner opencode</code> when you start. <a href="#requirements">What you need</a></p></details>`;
}
