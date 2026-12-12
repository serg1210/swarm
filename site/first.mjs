// A page recommendation only. The CLI checks the live queue before offering a start.
import { responseTarget } from './cards.mjs';

const refPattern = /^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*$/;
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const rank = size => size === 'S' ? 0 : size === 'M' ? 1 : 2;

function unavailable(reason) {
  return `<h2>${reason}</h2><a href="?">Clear selection and find another task</a>`;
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
    if (!open.length) return '<h2>No open tasks right now.</h2><a href="#rows">Browse projects and work in review</a>';
    const best = open.reduce((n, { task }) => Math.min(n, rank(task.size)), Infinity);
    const pool = open.filter(({ task }) => rank(task.size) === best);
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
    <p>Preview in your terminal to check availability and scope without claiming the task or spending quota.</p>
    <div class="cmd"><code id="c-first">npx github:serg1210/swarm first --repo serg1210/swarm --task ${task.ref}</code>
      <button type="button" data-copy="c-first">Copy preview</button></div>
    <p class="first-note">A separate start command may open a public PR under your name. For Codex, add <code>--runner codex</code> when you start. <a href="#requirements">What you need</a></p>`;
}
