import { isDeepStrictEqual } from 'node:util';
import { startHere } from './protocol.mjs';
import { issueDraft } from './issue-draft.mjs';
import { reviewTarget } from './project.mjs';
import { validateRepo } from './sponsor.mjs';
import { issueSource, importDraft } from './import-issue.mjs';

// Who must approve. CI and this manifest are the rules that judge every other change, so they ask for a second approval.
const review = { quorum: 1, ownerMayApprove: false, tiers: [{ paths: ['.github/**', '.swarm/projects/*/project.json'], quorum: 2 }] };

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
    paths: plan.paths, verify, sandbox: { network: false }, review,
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
      'Add the pinned CI verification and the review gate described in Swarm’s docs/ADOPTING.md.',
      'Check branch protections, including the required verify check and merge commits. Require swarm-review only once its workflows are on the default branch.',
      'Review the full diff in one setup PR with the task still in draft.',
      'Only after review, set the task status to ready, run swarm lint and review the final change.',
      'After merging, run swarm sync --repo ' + repo + '.',
      'Request a public project listing separately after the pilot.',
    ],
  };
}

// Runs Swarm at a commit the maintainer can read. Rules and tasks come from the base commit.
// npx starts outside the pull request's checkout, so a submitted .npmrc cannot configure the verifier.
// Node 24, here and in the review policy: the npm that ships with Node 22 cannot run a GitHub package pinned to a full commit.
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
          node-version: 24
      - name: Verify pull request
        env:
          PR_TITLE: \${{ github.event.pull_request.title }}
          BASE_SHA: \${{ github.event.pull_request.base.sha }}
          # The pinned commit runs, never a newer Swarm release found on the runner.
          SWARM_NO_AUTO_UPDATE: '1'
        # The runner is a throwaway VM, which is the sandbox here.
        run: npx -y github:serg1210/swarm#${pin} ci --cwd pr --base "$BASE_SHA" --title "$PR_TITLE" --unsafe-no-sandbox
`;

// Tells the policy below that a pull request or a review changed. It holds no permission, and a
// fork's copy of it can run nothing that matters: the policy reads the evidence from GitHub itself.
const reviewEventWorkflow = `name: swarm-review-event

on:
  pull_request:
    types: [opened, reopened, synchronize, edited, ready_for_review, converted_to_draft, closed]
  pull_request_review:
    types: [submitted, edited, dismissed]

permissions: {}

jobs:
  notify:
    runs-on: ubuntu-latest
    timeout-minutes: 1
    steps:
      - run: echo "Refresh the default branch review policy"
`;

// Publishes the swarm-review status. The review rules come from the manifests checked out from the
// default branch, never from a pull request. Comments and pull request events run that branch's copy
// of this file; a push or a manual run on another branch runs that branch's copy, which takes write
// access to the repository: the limit docs/REVIEW.md names.
const reviewWorkflow = pin => `name: swarm-review-policy

# Never check out a pull request, download artifacts, or run contributor input in this workflow.
on:
  issue_comment:
    types: [created, edited, deleted]
  workflow_run:
    workflows: [swarm-review-event]
    types: [completed]
  push:
    paths:
      - '.github/workflows/swarm-review*.yml'
      - '.swarm/projects/*/project.json'
  workflow_dispatch:

permissions:
  contents: read
  pull-requests: read

jobs:
  select:
    if: >-
      (github.event_name != 'issue_comment' || github.event.issue.pull_request) &&
      (github.event_name != 'push' || github.ref == format('refs/heads/{0}', github.event.repository.default_branch))
    runs-on: ubuntu-latest
    timeout-minutes: 5
    outputs:
      numbers: \${{ steps.targets.outputs.numbers }}
    steps:
      - uses: actions/setup-node@v4
        with:
          node-version: 24
      - id: targets
        env:
          GH_TOKEN: \${{ github.token }}
          # The pinned commit runs, never a newer Swarm release found on the runner.
          SWARM_NO_AUTO_UPDATE: '1'
        run: npx -y github:serg1210/swarm#${pin} review-status targets

  evaluate:
    needs: select
    if: needs.select.outputs.numbers != '[]'
    runs-on: ubuntu-latest
    timeout-minutes: 5
    strategy:
      fail-fast: false
      matrix:
        number: \${{ fromJSON(needs.select.outputs.numbers) }}
    concurrency:
      group: swarm-review-pr-\${{ matrix.number }}
      cancel-in-progress: false
    permissions:
      contents: read
      pull-requests: read
      statuses: write
    steps:
      - uses: actions/checkout@v4
        with:
          ref: refs/heads/\${{ github.event.repository.default_branch }}
          path: base
          persist-credentials: false
      - uses: actions/setup-node@v4
        with:
          node-version: 24
      - name: Evaluate current approvals
        env:
          GH_TOKEN: \${{ github.token }}
          NUMBER: \${{ matrix.number }}
          # The pinned commit runs, never a newer Swarm release found on the runner.
          SWARM_NO_AUTO_UPDATE: '1'
        run: npx -y github:serg1210/swarm#${pin} review-status "$NUMBER" --cwd base
`;

const oid = x => typeof x === 'string' && /^[a-f0-9]{40}$/.test(x);

/**
 * One draft setup pull request from a fresh preview: the manifest and up to five draft tasks.
 * A draft task is never offered, so nothing runs until the maintainer writes and readies one.
 */
/**
 * `solo`: the person running setup owns the repository personally, so their own approval has to be
 * able to pass the gate, with a recorded agent review standing in for the second person on the tier.
 */
export function setupPull(preview, pin, { solo = false } = {}) {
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
    review: solo ? { ...review, ownerMayApprove: true, ownerAgentReview: true } : review,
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
  const add = (name, value) => 'https://github.com/' + repo + '/new/' + branch + '?' +
    new URLSearchParams({ filename: '.github/workflows/' + name, value });
  const workflows = { 'swarm-verify.yml': verifyWorkflow(pin), 'swarm-review.yml': reviewWorkflow(pin), 'swarm-review-event.yml': reviewEventWorkflow };
  const who = solo
    ? 'You own this repository, so your own approval counts (`ownerMayApprove`): comment `Swarm approve <full commit id>` on a pull request. On your own pull request, a change to CI or to `project.json` also needs an agent review that you record (`ownerAgentReview`); on someone else’s it needs two approvals. Turn both off when a second maintainer joins: see [who can approve](https://github.com/serg1210/swarm/blob/main/docs/REVIEW.md).'
    : 'As written, a pull request needs the approval of a collaborator other than its author, and a change to CI or to `project.json` needs two. In an organisation’s repository no account is the owner, so `ownerMayApprove` and `ownerAgentReview` change nothing for this check. See [who can approve](https://github.com/serg1210/swarm/blob/main/docs/REVIEW.md).';
  const gate = ' The `swarm-review` check passes once a pull request has the approvals `review` in `project.json` asks for. ' + who;
  const requireStep = '- [ ] After merging, run `npx github:serg1210/swarm adopt ' + repo + ' --require-checks`. It makes `verify` and `swarm-review` required on the default branch. Not before: the review gate runs from the default branch.';
  // Only numbers and fixed text go into the description: issue titles are someone else's words.
  // `committed`: the workflows are in the pull request. Otherwise the login may not write workflows, and links add them.
  const checklist = committed => [
    'This adds a [Swarm](https://github.com/serg1210/swarm) project so volunteers can spend spare AI quota on tasks you publish. Nothing is offered to anyone until you mark a task `ready`.',
    '',
    '- [ ] Check `' + dir + 'project.json`: the test command, and narrow what a contribution may change with `paths` and `protect`. Checks run with no network and no install step, so tests that need dependencies also need a `sandbox.image` that has them.',
    '- [ ] Say what the project is building toward. In the same file, add a `vision`, one line on where the project is going in its users’ terms, and a first entry in `milestones` with an `id`, a `benefit` (one line on what reaching it gives users) and `tasks`, the ids of the tasks from the next step that it needs. A task’s id is its file name without `.md`. Agents and reviewers see the vision with every task, and the milestone with each task it lists.',
    issues.length ? '- [ ] Finish the draft tasks for ' + issues.join(', ') + ': write the goal and acceptance, list the editable `paths`, add a test next to the task, then set `status: ready`. Delete any you do not want.'
      : '- [ ] Add a first task with `npx github:serg1210/swarm new-task --title "..."`. None was drafted because no open, unassigned issue carries `good first issue` or `help wanted`.',
    committed ? '- [ ] Read the three workflows under `.github/workflows/`: the pinned `verify` check and the review gate.' + gate
      : '- [ ] Add three workflows to this pull request, which your login could not write: [the pinned check](' + add('swarm-verify.yml', workflows['swarm-verify.yml']) + '), [the review gate](' + add('swarm-review.yml', workflows['swarm-review.yml']) + ') and [its trigger](' + add('swarm-review-event.yml', workflows['swarm-review-event.yml']) + ').' + gate,
    requireStep,
    '- [ ] Tell contributors: add this line to README.md and AGENTS.md. ' + startHere,
    '- [ ] After merging, run `npx github:serg1210/swarm sync --repo ' + repo + '` to open the issues that workers claim on.',
    '- [ ] To appear on the Swarm page, [propose the listing](https://serg1210.github.io/swarm/?' + new URLSearchParams({ project: repo }) + ').',
    '',
    'Details: [Adopting Swarm](https://github.com/serg1210/swarm/blob/main/docs/ADOPTING.md).',
  ].join('\n');
  return { repo, repositoryId, base, branch, title: 'Set up Swarm', body: checklist(false), bodyCommitted: checklist(true), files,
    workflows: Object.fromEntries(Object.entries(workflows).map(([name, text]) => ['.github/workflows/' + name, text])) };
}

/** `api(method, endpoint, body)` is one GitHub REST call made with the maintainer's own login. */
export async function openSetupPull(kit, api, pause = 2000) {
  const { repo, repositoryId, base, branch, title, bodyCommitted, files, workflows = {} } = kit;
  let { body } = kit;
  const at = 'repos/' + repo;
  const meta = await api('GET', at);
  if (meta.id !== repositoryId) throw new Error('The repository changed since the preview. Run swarm adopt again.');
  const commit = await api('GET', at + '/git/commits/' + base);
  const plant = set => api('POST', at + '/git/trees', { base_tree: commit.tree.sha,
    tree: Object.entries(set).map(([path, content]) => ({ path, mode: '100644', type: 'blob', content })) });
  // GitHub refuses a tree with workflow files from a login without the workflow scope. Then the checklist links them.
  let tree = Object.keys(workflows).length ? await plant({ ...files, ...workflows }).catch(() => null) : null;
  kit.committed = Boolean(tree); // tells the caller which files the pull request holds
  if (tree) body = bodyCommitted;
  else tree = await plant(files);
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

const RULE = 'Swarm review and verification';
const ACTIONS = 15368; // GitHub Actions: only a workflow in this repository can report the two checks

/**
 * Make `verify` and `swarm-review` required on the default branch, behind pull requests. Refused until
 * the gate's workflows and a project are on that branch: before then nothing could report the checks,
 * and no pull request could merge, the setup one included.
 */
export async function requireChecks(repo, api) {
  validateRepo(repo);
  const at = 'repos/' + repo;
  const meta = await api('GET', at);
  if (!meta?.permissions?.admin) throw new Error('Requiring checks takes GitHub ADMIN access to the repository.');
  const ref = '?ref=' + encodeURIComponent(meta.default_branch);
  const has = path => api('GET', at + '/contents/' + path + ref).then(Boolean, () => false);
  const absent = path => new Error(path + ' is not on ' + meta.default_branch + ' yet. Merge the setup pull request first.');
  for (const path of ['.github/workflows/swarm-verify.yml', '.github/workflows/swarm-review.yml', '.github/workflows/swarm-review-event.yml']) {
    if (!await has(path)) throw absent(path);
  }
  // An empty projects folder is not a project: the gate would have no policy to read.
  const dirs = await api('GET', at + '/contents/.swarm/projects' + ref).catch(() => []);
  let project = false;
  for (const dir of Array.isArray(dirs) ? dirs : []) {
    if (dir?.type === 'dir' && await has('.swarm/projects/' + encodeURIComponent(dir.name) + '/project.json')) { project = true; break; }
  }
  if (!project) throw absent('.swarm/projects/<id>/project.json');
  // Only a definite "off" refuses: a login that cannot read this setting is not proof of anything.
  if ((await api('GET', at + '/actions/permissions').catch(() => null))?.enabled === false) {
    throw new Error('GitHub Actions is turned off for ' + repo + '. Turn it on first: workflows report the two checks, so no pull request could merge.');
  }
  let mine;
  for (let page = 1; !mine; page++) {
    const rules = await api('GET', at + '/rulesets?per_page=100&page=' + page);
    mine = (Array.isArray(rules) ? rules : []).find(r => r.name === RULE);
    if (!Array.isArray(rules) || rules.length < 100) break;
  }
  if (mine) {
    // The list carries no rules. A rule that is off, or edited to stop requiring a check, is not "already there".
    const full = await api('GET', at + '/rulesets/' + mine.id);
    const required = (full?.rules || []).flatMap(r => r.type === 'required_status_checks' ? r.parameters?.required_status_checks || [] : []).map(c => c.context);
    const missing = ['verify', 'swarm-review'].find(c => !required.includes(c));
    const branch = ['~DEFAULT_BRANCH', '~ALL', 'refs/heads/' + meta.default_branch];
    const ref = full?.conditions?.ref_name;
    // A rule of this name on another branch, on tags, or one that some accounts may skip, does not protect the default branch.
    const wrong = full?.enforcement !== 'active' ? 'is not active'
      : missing ? 'does not require `' + missing + '`'
      : full.target !== 'branch' || !ref?.include?.some(r => branch.includes(r)) || ref.exclude?.some(r => branch.includes(r)) ? 'does not cover ' + meta.default_branch
      : full.bypass_actors?.length ? 'lets some accounts bypass it' : '';
    if (wrong) {
      throw new Error('A ruleset named "' + RULE + '" exists but ' + wrong +
        '. Nothing was changed. Fix or delete it under Settings, Rules, then run this again.');
    }
    return { id: mine.id, created: false, mergeCommits: meta.allow_merge_commit !== false };
  }
  const made = await api('POST', at + '/rulesets', {
    name: RULE, target: 'branch', enforcement: 'active', bypass_actors: [],
    conditions: { ref_name: { include: ['~DEFAULT_BRANCH'], exclude: [] } },
    rules: [{ type: 'deletion' }, { type: 'non_fast_forward' },
      { type: 'pull_request', parameters: { allowed_merge_methods: ['merge', 'squash', 'rebase'], dismiss_stale_reviews_on_push: false,
        require_code_owner_review: false, require_last_push_approval: false, required_approving_review_count: 0, required_review_thread_resolution: false } },
      { type: 'required_status_checks', parameters: { strict_required_status_checks_policy: false,
        required_status_checks: [{ context: 'verify', integration_id: ACTIONS }, { context: 'swarm-review', integration_id: ACTIONS }] } }],
  });
  return { id: made.id, created: true, mergeCommits: meta.allow_merge_commit !== false };
}
