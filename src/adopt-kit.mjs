import { isDeepStrictEqual } from 'node:util';
import { startHere } from './protocol.mjs';
import { issueDraft } from './issue-draft.mjs';
import { reviewTarget } from './project.mjs';
import { validateRepo } from './sponsor.mjs';
import { issueSource, importDraft } from './import-issue.mjs';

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

// Runs Swarm at a commit the maintainer can read. Rules and tasks come from the base commit.
// npx starts outside the pull request's checkout, so a submitted .npmrc cannot configure the verifier.
const verifyWorkflow = pin => `name: swarm-verify

on:
  pull_request:
    types: [opened, synchronize, reopened, ready_for_review, edited]

permissions:
  contents: read

concurrency:
  group: swarm-verify-\${{ github.event.pull_request.number }}
  cancel-in-progress: true

jobs:
  verify:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    steps:
      - uses: actions/checkout@v4
        with:
          ref: refs/pull/\${{ github.event.pull_request.number }}/head
          path: pr
          fetch-depth: 0
          persist-credentials: false
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - name: Verify pull request
        env:
          PR_TITLE: \${{ github.event.pull_request.title }}
          BASE_SHA: \${{ github.event.pull_request.base.sha }}
        # The runner is a throwaway VM, which is the sandbox here.
        run: npx -y github:serg1210/swarm#${pin} ci --cwd pr --base "$BASE_SHA" --title "$PR_TITLE" --unsafe-no-sandbox
`;

const oid = x => typeof x === 'string' && /^[a-f0-9]{40}$/.test(x);

/**
 * One draft setup pull request from a fresh preview: the manifest and up to five draft tasks.
 * A draft task is never offered, so nothing runs until the maintainer writes and readies one.
 */
export function setupPull(preview, pin) {
  if (preview?.permission !== 'ADMIN') throw new Error('Setup requires GitHub ADMIN access to the repository.');
  const { repo, repositoryId, base, checks, candidates } = preview;
  validateRepo(repo);
  if (!Number.isSafeInteger(repositoryId) || repositoryId < 1 || !oid(base) || !oid(pin)) {
    throw new Error('Incomplete preview. Run swarm adopt again.');
  }
  if (!Array.isArray(checks) || !checks.length) throw new Error('No test command found. Add one before setting up Swarm.');
  const dir = '.swarm/projects/core/';
  const project = {
    name: repo.split('/')[1], verify: checks, sandbox: { network: false },
    review: { quorum: 1, ownerMayApprove: false },
  };
  const files = { [dir + 'project.json']: JSON.stringify(project, null, 2) + '\n' };
  const issues = [];
  for (const c of (Array.isArray(candidates) ? candidates : []).slice(0, 5)) {
    const source = issueSource(c?.url);
    if (source.repo !== repo.toLowerCase() || source.number !== c.issue) throw new Error('Issue unavailable or changed. Run swarm adopt again.');
    files[dir + 'tasks/' + source.id + '.md'] = importDraft(source, { isPR: false, state: 'open', html_url: c.url, title: c.title });
    issues.push('#' + source.number);
  }
  const branch = 'swarm-setup'; // no slash: GitHub's new-file link takes the branch from the path
  const addCheck = 'https://github.com/' + repo + '/new/' + branch + '?' +
    new URLSearchParams({ filename: '.github/workflows/swarm-verify.yml', value: verifyWorkflow(pin) });
  // Only numbers and fixed text go into the description: issue titles are someone else's words.
  const body = [
    'This adds a [Swarm](https://github.com/serg1210/swarm) project so volunteers can spend spare AI quota on tasks you publish. Nothing is offered to anyone until you mark a task `ready`.',
    '',
    '- [ ] Check `' + dir + 'project.json`: the test command, and narrow what a contribution may change with `paths` and `protect`. Checks run with no network and no install step, so tests that need dependencies also need a `sandbox.image` that has them.',
    issues.length ? '- [ ] Finish the draft tasks for ' + issues.join(', ') + ': write the goal and acceptance, list the editable `paths`, add a test next to the task, then set `status: ready`. Delete any you do not want.'
      : '- [ ] Add a first task with `npx github:serg1210/swarm new-task --title "..."`. None was drafted because no open, unassigned issue carries `good first issue` or `help wanted`.',
    '- [ ] [Add the pinned check to this pull request](' + addCheck + '), then require the `verify` check and allow merge commits in the branch rules.',
    '- [ ] Tell contributors: add this line to README.md and AGENTS.md. ' + startHere,
    '- [ ] After merging, run `npx github:serg1210/swarm sync --repo ' + repo + '` to open the issues that workers claim on.',
    '- [ ] To appear on the Swarm page, [propose the listing](https://serg1210.github.io/swarm/?' + new URLSearchParams({ project: repo }) + ').',
    '',
    'Details: [Adopting Swarm](https://github.com/serg1210/swarm/blob/main/docs/ADOPTING.md).',
  ].join('\n');
  return { repo, repositoryId, base, branch, title: 'Set up Swarm', body, files };
}

/** `api(method, endpoint, body)` is one GitHub REST call made with the maintainer's own login. */
export async function openSetupPull({ repo, repositoryId, base, branch, title, body, files }, api, pause = 2000) {
  const at = 'repos/' + repo;
  const meta = await api('GET', at);
  if (meta.id !== repositoryId) throw new Error('The repository changed since the preview. Run swarm adopt again.');
  const commit = await api('GET', at + '/git/commits/' + base);
  const tree = await api('POST', at + '/git/trees', { base_tree: commit.tree.sha,
    tree: Object.entries(files).map(([path, content]) => ({ path, mode: '100644', type: 'blob', content })) });
  const made = await api('POST', at + '/git/commits', { message: title, tree: tree.sha, parents: [base] });
  try { await api('POST', at + '/git/refs', { ref: 'refs/heads/' + branch, sha: made.sha }); }
  catch { throw new Error('Could not create the ' + branch + ' branch in ' + repo + '. If it already exists, review or delete it, then retry.'); }
  try {
    return (await api('POST', at + '/pulls', { title, body, head: branch, base: meta.default_branch, draft: true })).html_url;
  } catch (error) {
    // The call can fail after GitHub opened the pull request: look before removing its branch,
    // and look twice, because the list can trail a pull request opened a moment ago.
    for (const wait of [0, pause]) {
      await new Promise(done => setTimeout(done, wait));
      const open = await api('GET', at + '/pulls?state=open&head=' + repo.split('/')[0] + ':' + branch).catch(() => null);
      if (!Array.isArray(open)) {
        throw new Error('Could not open the pull request (' + error.message + '), or confirm that none was opened. Check ' +
          repo + ' for a ' + branch + ' branch before retrying.', { cause: error });
      }
      const mine = open.find(pull => pull?.head?.sha === made.sha && typeof pull.html_url === 'string'); // the commit made above
      if (mine) return mine.html_url;
    }
    await api('DELETE', at + '/git/refs/heads/' + branch).catch(() => {}); // the branch made above, so a retry starts clean
    throw error;
  }
}
