// Preview one task without selecting a runner or claiming anything.
import { reviewTarget, verifySteps } from './project.mjs';
import { guidedNames } from './runners/index.mjs';

const rank = (size) => size === 'S' ? 0 : size === 'M' ? 1 : 2;
const refPattern = /^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*$/;
const shaPattern = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
const safeText = (value) => String(value).replace(/\p{C}/gu, ' ');
const stated = (value) => typeof value === 'string' && safeText(value).trim() !== '';
const quote = (s) => /^[\w./-]+$/.test(s) ? s : "'" + s.replaceAll("'", "'\\''") + "'";

export function validateFirst(args) {
  const start = args.start !== undefined;
  const allow = start ? ['_', 'repo', 'task', 'start', 'runner'] : ['_', 'repo', 'project', 'task', 'json', 'runner'];
  if (args._.length || Object.keys(args).some((k) => !allow.includes(k)) ||
      (args.task !== undefined && !refPattern.test(args.task)) ||
      (args.repo !== undefined && (!args.repo || /^-|\p{C}/u.test(args.repo))) ||
      (args.project !== undefined && !/^[a-z0-9][a-z0-9-]*$/.test(args.project)) ||
      (args.runner !== undefined && !guidedNames.includes(args.runner)) ||
      (start && (!args.repo || !args.task || !shaPattern.test(args.start)))) {
    throw new Error('Use swarm first [--repo <repo>] [--project <id>] [--task <project/task>] [--runner <name>] [--json], or the exact --start command from the preview.');
  }
}

export function previewCommand(repo, task) {
  validateFirst({ _: [], repo, task });
  return 'npx github:serg1210/swarm first --repo ' + quote(repo) + ' --task ' + task;
}

export function firstPreview(rows, random = Math.random) {
  const open = rows.filter(r => r.state === 'open' && r.task.paths?.length && verifySteps(r.project, r.task).length);
  // Spread simultaneous visitors across the smallest available tasks.
  const best = open.reduce((n, r) => Math.min(n, rank(r.task.size)), Infinity);
  const pool = open.filter(r => rank(r.task.size) === best);
  const row = pool[Math.floor(random() * pool.length)];
  if (!row) {
    const reason = rows.some(r => r.state === 'claimed') ? 'Work is already claimed or in review.'
      : rows.some(r => r.state === 'unpublished') ? 'Waiting for a maintainer to run swarm sync.'
      : rows.some(r => r.state === 'stuck') ? 'A maintainer needs to revisit a rejected task.'
      : 'No matching task with editable paths and checks. Use swarm tasks to see the queue.';
    // Point to a real submission when possible, without claiming work or granting review rights.
    let link;
    for (const row of rows) {
      if (row.state !== 'claimed' || typeof row.github !== 'string' ||
          !/^[a-z0-9_-]+\/[a-z0-9_-][a-z0-9_.-]*$/i.test(row.github)) continue;
      const pr = row.claims?.find(c => c.submitted && !c.mine && Number.isSafeInteger(c.number) && c.number > 0);
      if (pr) {
        link = 'https://github.com/' + row.github + '/pull/' + pr.number;
        break;
      }
    }
    const review = link ? 'Review ' + link : 'Review a proposed change';
    return { task: null, reason: reason + '\n' + review + ' or find a bug, missing test or small refactor. What would you like to try?' };
  }
  const { repo, base, project, task, github } = row;
  if (!refPattern.test(task.ref) || !shaPattern.test(base) || /^-|\p{C}/u.test(repo)) throw new Error('Invalid task, repository or revision.');
  const vision = [project.vision, project.description].find(stated);
  return {
    repo, base, task: task.ref, title: task.title, outcome: task.outcome, size: task.size,
    ...(vision ? { vision } : {}),
    ...reviewTarget(task),
    paths: task.paths, checks: verifySteps(project, task).map(s => s.name),
    network: Boolean(project.sandbox?.network),
    publication: github ? 'May create a fork, post a claim and progress, and open a pull request under your GitHub account.'
      : 'Writes a claim and, after verification, a signed submission branch to this Git remote.',
    start: previewCommand(repo, task.ref) + ' --start ' + base,
  };
}

export function renderFirst(p) {
  // The session asking for the preview already uses the volunteer's quota, so only promise what Swarm itself did not do.
  const header = 'Preview only. No Swarm task agent started and nothing claimed.';
  if (!p.task) return header + '\n' + p.reason;
  const target = reviewTarget(p);
  return [
    header, '', p.repo + ' · ' + p.task + ' [' + p.size + ']', p.title, ...(p.outcome ? [p.outcome] : []),
    ...(stated(p.vision) ? ['Project vision  ' + p.vision] : []),
    'Editable paths  ' + p.paths.join(', '), 'Checks  ' + p.checks.join(', '),
    ...(target ? [`Response target  @${target.reviewer} aims to reply within ${target.reviewHours} hours of PR creation.`] : []),
    ...(p.network ? ['This project requests network access for verification.'] : []),
    ...(p.network === false ? ['Verification network off'] : []),
    '', 'Starting uses your plan for one attempt. ' + p.publication,
    'To start this task at this revision, run', p.start,
  ].map(safeText).join('\n');
}
