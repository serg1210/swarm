import { lintRepo } from './lint.mjs';
import { loadProject } from './project.mjs';
import { openTasks } from './worker.mjs';
import { starterTasks } from './pilot.mjs';
import { requiredQuorum } from './quorum.mjs';

const evidence = [
  'Obtain explicit maintainer permission and agree on reviewers.',
  'Run the checks offline on the proposed revision.',
  'Complete a volunteer fork PR and confirm independent review before requesting a listing.',
];

const plural = (n, word) => word + (n === 1 ? '' : 's');

// Local preflight only. No scripts, authentication, enrollment or live claim checks.
export function readiness(root, projectId, reviewers = '0') {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(projectId || '')) throw new Error('Specify a project with --project <id>.');
  if (!/^\d+$/.test(reviewers) || !Number.isSafeInteger(Number(reviewers))) throw new Error('Use a whole number of available reviewers.');
  const issues = lintRepo(root).filter(p => p.file === '.swarm/projects/' + projectId || p.file.startsWith('.swarm/projects/' + projectId + '/'));
  const result = { project: projectId, reviewers: Number(reviewers), starters: [], reviewGaps: [], offlineConfigured: false,
    blockers: issues.map(p => p.file + ' — ' + p.problem), evidence, localPass: false };
  if (issues.length) return result;
  let project;
  try {
    project = loadProject(root, projectId);
  } catch {
    result.blockers.push('Cannot load this project. Check its manifest and tasks.');
    return result;
  }
  result.offlineConfigured = !project.sandbox?.network && project.verify.length > 0 &&
    project.verify.every(s => typeof s.run === 'string' && s.run.trim());
  if (!result.offlineConfigured) result.blockers.push('Configure verification with network access off.');
  const candidates = starterTasks(openTasks([project], root, new Map()));
  for (const task of candidates) {
    const needed = requiredQuorum(project, task.paths);
    if (needed <= result.reviewers) result.starters.push(task.ref);
    else result.reviewGaps.push({ ref: task.ref, required: needed });
  }
  if (!result.reviewers) result.blockers.push('Confirm the number of independent reviewers with --reviewers.');
  if (candidates.length < 3) result.blockers.push('Provide three distinct unfinished small tasks with editable paths and checks.');
  else if (result.starters.length < 3) result.blockers.push('Too few available reviewers for the task approval requirements.');
  result.localPass = !result.blockers.length;
  return result;
}

export function renderReadiness(r) {
  return [r.localPass ? 'Local checks passed. Human evidence still required.' : 'Local checks incomplete.',
    r.starters.length + ' eligible small ' + plural(r.starters.length, 'task') + ' with ' + r.reviewers + ' declared ' + plural(r.reviewers, 'reviewer') + '. Live availability unknown.',
    ...r.starters.map(ref => '  ' + ref),
    ...(r.reviewGaps ?? []).map(g => '  ' + g.ref + ' needs ' + g.required + ' ' + plural(g.required, 'reviewer')),
    ...r.blockers.map(b => '- ' + b),
    'Before public listing', ...r.evidence.map(s => '- ' + s)].join('\n');
}
