// A page recommendation only. The CLI checks the live queue before offering a start.
import { responseTarget } from './cards.mjs';

const refPattern = /^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*$/;
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const rank = task => task.size === 'S' ? (task.starterHours ? 0 : 1) : task.size === 'M' ? 2 : 3;

function unavailable(reason) {
  return `<h2>${reason}</h2><a href="?">Find another task</a><p>Or <a href="#help">test Swarm on your device</a> without waiting.</p>`;
}

export function firstCard(projects, search = '', draw = 0) {
  const refs = new URLSearchParams(search).getAll('task');
  if (refs.length > 1) return unavailable('This link specifies more than one task.');
  if (refs.length && !refPattern.test(refs[0])) return unavailable('This link has an invalid task reference.');

  const open = projects.flatMap(project => (project.tasks || [])
    .filter(t => t.state === 'o' && typeof t.ref === 'string' && refPattern.test(t.ref) && t.ref.split('/')[0] === project.id)
    .map(task => ({ project, task })));
  let pick;
  if (refs.length) {
    pick = open.find(({ task }) => task.ref === refs[0]);
    if (!pick) return unavailable('The linked task is missing or no longer open.');
  } else {
    if (!open.length) return '<h2>All tasks are taken for now.</h2><p><a href="#help">Test the board</a> while others finish their work.</p><a href="#rows">Browse projects and work in review</a>';
    const best = open.reduce((n, { task }) => Math.min(n, rank(task)), Infinity);
    const pool = open.filter(({ task }) => rank(task) === best);
    pick = pool[Math.floor(draw * pool.length)];
  }

  const { project, task } = pick;
  const target = responseTarget(task);
  const size = task.size === 'S' ? 'Small' : task.size === 'M' ? 'Medium' : task.size === 'L' ? 'Large' : 'Unestimated';
  return `<div class="first-meta">
      <span>${esc(project.name || project.id)} · ${size} task</span>
      <a href="?task=${task.ref}">Link to this task</a>
    </div>
    <h2>${esc(task.outcome || task.title)}</h2>
    ${target ? `<p>${esc(target)}</p>` : ''}
    <p>Have Claude Code or Codex on a computer? Paste this request there. Review the plan before using your AI quota or posting to GitHub.</p>
    <div class="actions"><button type="button" id="ask-ai" data-preview="${task.ref}" aria-controls="ai-note">Copy request for my AI</button></div>
    <div id="ai-note" hidden>
      <p role="status" id="ai-status"></p>
      <textarea rows="5" aria-label="Request for your AI" id="ai-message" readonly></textarea>
    </div>
    <details><summary>Terminal preview &amp; requirements</summary>
    <div class="cmd"><code id="c-first">npx github:serg1210/swarm first --repo serg1210/swarm --task ${task.ref}</code>
      <button type="button" data-copy="c-first">Copy preview</button></div>
    <p class="first-note">A separate start command may open a public PR under your name. For Codex, add <code>--runner codex</code> when you start. <a href="#requirements">What you need</a></p></details>`;
}
