import { isDeepStrictEqual } from 'node:util';
import { startHere } from './protocol.mjs';
import { issueDraft } from './issue-draft.mjs';
import { reviewTarget } from './project.mjs';
import { validateRepo } from './sponsor.mjs';

/** Build a proposal from a fresh adoption preview. The maintainer decides what to apply. */
export function adoptionKit(preview, plan) {
  if (preview?.permission !== 'ADMIN') throw new Error('Setup requires GitHub ADMIN access to the repository.');
  const { repo, repositoryId, base, candidates } = preview;
  validateRepo(repo);
  if (!Number.isSafeInteger(repositoryId) || repositoryId < 1 || typeof base !== 'string' ||
      !/^[a-f0-9]{40}$/.test(base) || plan?.repo !== repo || plan.repositoryId !== repositoryId || plan.base !== base) {
    throw new Error('Repository or base mismatch. Review a fresh preview and update the plan.');
  }
  const verify = [{ name: 'npm', run: 'npm test' }];
  if (!isDeepStrictEqual(preview.checks, verify)) {
    throw new Error('This setup proposal requires npm test as the only detected check.');
  }
  const { issue } = plan;
  const matches = Array.isArray(candidates) ? candidates.filter(c => c?.issue === issue) : [];
  if (!Number.isSafeInteger(issue) || issue < 1 || matches.length !== 1 || matches[0].status !== 'draft' ||
      matches[0].url !== 'https://github.com/' + repo + '/issues/' + issue) {
    throw new Error('Issue unavailable or changed. Choose an eligible issue from a fresh preview.');
  }
  const target = reviewTarget(plan);
  if (!target) throw new Error('Supply an agreed reviewer login without @ and reviewHours of 24 or 48.');

  // Only maintainer-supplied scope, instructions and test source go into the draft.
  const { id, markdown, testSource } = issueDraft(plan);
  const task = markdown.replace(/^---\n/, '---\nreviewer: ' + JSON.stringify(target.reviewer) +
    '\nreviewHours: ' + target.reviewHours + '\n');
  if (/[\0\p{Cs}]/u.test(task) || /[\0\p{Cs}]/u.test(testSource)) throw new Error('Expected UTF-8 text for the task and test.');
  const project = {
    paths: plan.paths, verify, sandbox: { network: false },
    review: { quorum: 1, ownerMayApprove: false },
  };
  const dir = '.swarm/projects/core/';
  return {
    repo, repositoryId, base, issue,
    files: {
      [dir + 'project.json']: JSON.stringify(project, null, 2) + '\n',
      [dir + 'tasks/' + id + '.md']: task,
      [dir + 'tasks/' + id + '.test.mjs']: testSource,
    },
    nextSteps: [
      'Inspect the scope, task instructions, test source and npm scripts.',
      'Check the default branch still points to the pinned base and no proposed file already exists.',
      'Reproduce the project checks offline and confirm the protected test catches the current bug.',
      'Confirm the reviewer agrees to the published response target.',
      'If the repository has no Swarm protocol reference, include this line in README.md and AGENTS.md in the setup PR. ' + startHere,
      'Add the pinned CI verification described in Swarm’s docs/ADOPTING.md.',
      'Check branch protections, including the required verify check and merge commits.',
      'Review the full diff in one setup PR with the task still in draft.',
      'Only after review, set the task status to ready, run swarm lint and review the final change.',
      'After merging, run swarm sync --repo ' + repo + '.',
      'Request a public project listing separately after the pilot.',
    ],
  };
}
