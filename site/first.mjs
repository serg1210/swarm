import { homeRepo, targetCommand, validRepo } from './target-command.mjs';
import { taskLink, resolveTarget } from './target-links.mjs';
// A page recommendation only. The CLI checks the live queue before offering a start.
import { responseTarget } from './cards.mjs';

const refPattern = /^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*$/;
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const rank = size => size === 'S' ? 0 : size === 'M' ? 1 : 2;

// Short, visitor-facing labels for Swarm's launch tasks. Keep the full brief
// and acceptance criteria in the source task, and other projects' own wording.
const summaries = {
  'core/boost-effect': 'Show how much sooner a boost could ship a release',
  'core/boost-minimum': 'Explain when a boost is too small to start a task',
  'core/catalog-title-clean': 'Remove invisible characters from task titles',
  'core/draft-text-controls': 'Keep hidden characters out of task drafts',
  'core/focus-current-version': 'Finish the current release before starting the next one',
  'core/join-same-second': 'Keep submitted changes visible after a refresh',
  'core/ledger-markdown-literal': 'Keep names in reports from turning into links',
  'core/ledger-terminal-text': 'Show contributor names as plain text in the terminal',
  'core/lint-task-fields': 'Catch mistakes in task sizes and checks',
  'core/partial-proposal': 'Check for newer proposals before marking one closed',
  'core/pilot-pr-address': 'Count only valid pull request links in pilot results',
  'core/proposal-walkthrough': 'Show project owners how to reopen a saved proposal',
  'core/schedule-hours-cap': 'Limit each donation timer to one week',
  'core/signal-clock': 'Show when someone is already working on a task',
  'core/stage-and-demo': 'Show each release’s stage and where to try it',
  'core/starter-exclusions': 'Skip duplicate or declined ideas when suggesting tasks',
  'core/starter-publication': 'Count only confirmed, published starter tasks',
  'core/stats-plural': 'Show “1 task” and “1 worker” in project stats',
  'core/token-effort': 'Estimate how much AI quota a release needs',
  'core/version-lint': 'Help teams plan a release they can finish in a week',
};

export function taskSummary(repo, task) {
  if (repo === homeRepo && Object.hasOwn(summaries, task.ref)) return summaries[task.ref];
  return task.outcome || task.title;
}

const noteField = `<div id="ai-note" hidden>
      <p role="status" id="ai-status"></p>
      <textarea rows="5" aria-label="Request for your AI" id="ai-message" readonly></textarea>
    </div>`;

// Use only a number from an open GitHub PR. Never put third-party titles, URLs or bodies into the prompt.
function findWork(projects, otherPulls, draw, reason) {
  const tasks = projects.filter(p => (p.repo || homeRepo) === homeRepo).flatMap(p => p.tasks || []);
  const reviews = tasks.filter(t => t.state === 'r').map(t => t.pr).concat(otherPulls)
    .filter(p => Number.isSafeInteger(p?.n) && p.n > 0 && !p.closed && !p.merged && !p.draft);
  const pr = reviews[Math.floor(draw * reviews.length)]?.n;
  const repo = 'https://github.com/serg1210/swarm';
  return `<h2>${reason}</h2>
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

function unavailable(reason) {
  return `<h2>${reason}</h2><a href="?">Find another task</a><p>Or <a href="#help">test Swarm on your device</a> without waiting.</p>`;
}

export function firstCard(projects, search = '', draw = 0, otherPulls = []) {
  const refs = new URLSearchParams(search).getAll('task');
  if (refs.length > 1) return unavailable('This link specifies more than one task.');
  if (refs.length && !refPattern.test(refs[0])) return unavailable('This link has an invalid task reference.');

  const entries = projects.map(p => ({ project: p.id, repo: p.repo || homeRepo }));
  const choice = resolveTarget(search, entries);
  if (new URLSearchParams(search).has('projectKey') && !choice) return unavailable('This project is unavailable.');
  const open = projects.filter(p => p.available !== false && validRepo(p.repo || homeRepo)).flatMap(project => (project.tasks || [])
    .filter(t => t.state === 'o' && typeof t.ref === 'string' && refPattern.test(t.ref) && t.ref.split('/')[0] === project.id)
    .map(task => ({ project, task })));
  if (!open.length) {
    const reason = refs.length ? 'The linked task is missing or no longer open.' : 'No open tasks. Help find the next one.';
    return findWork(projects, otherPulls, draw, reason);
  }
  let pick;
  if (refs.length) {
    pick = open.find(({ project, task }) => task.ref === choice?.ref && (project.repo || homeRepo) === choice.repo);
    if (!pick) return unavailable('The linked task is missing or no longer open.');
  } else {
    const best = open.reduce((n, { task }) => Math.min(n, rank(task.size)), Infinity);
    const pool = open.filter(({ task }) => rank(task.size) === best);
    pick = pool[Math.floor(draw * pool.length)];
  }

  const { project, task } = pick;
  const repo = project.repo || homeRepo;
  const target = responseTarget(task);
  const size = task.size === 'S' ? 'Small' : task.size === 'M' ? 'Medium' : task.size === 'L' ? 'Large' : 'Unestimated';
  return `<div class="first-meta">
      <span>${esc(project.name || project.id)} · ${size} task</span>
      <a href="${esc(taskLink(repo, task.ref))}">Link to this task</a>
    </div>
    <h2>${esc(taskSummary(repo, task))}</h2>
    ${target ? `<p>${esc(target)}</p>` : ''}
    <p>Paste the request into Claude Code or Codex. Review the plan before spending AI quota or posting to GitHub.</p>
    <div class="actions"><button type="button" id="ask-ai" data-repo="${esc(repo)}" data-preview="${task.ref}" aria-controls="ai-note">Copy request for my AI</button></div>
    ${noteField}
    <details><summary>Terminal preview &amp; requirements</summary>
    <div class="cmd"><code id="c-first">${esc(targetCommand({ repo, ref: task.ref, runner: 'claude' }))}</code>
      <button type="button" data-copy="c-first">Copy preview</button></div>
    <p class="first-note">A separate start command may open a public PR under your name. For Codex, add <code>--runner codex</code> when you start. <a href="#requirements">What you need</a></p></details>`;
}
