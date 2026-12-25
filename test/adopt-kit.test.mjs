import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { adoptionKit, setupPull, openSetupPull, requireChecks } from '../src/adopt-kit.mjs';
import { policyFor } from '../src/review-policy.mjs';
import { lintRepo } from '../src/lint.mjs';
import { loadProjects } from '../src/project.mjs';
import { openTasks } from '../src/worker.mjs';

const bin = fileURLToPath(new URL('../bin/swarm.mjs', import.meta.url));
const plan = {
  repo: 'org/pkg', repositoryId: 77, base: 'a'.repeat(40), issue: 9,
  title: 'Preserve zero', outcome: 'A count of zero remains zero',
  goal: 'Distinguish zero from missing.', acceptance: ['Zero stays zero.'],
  paths: ['src/count.js', 'test/count.test.mjs'], testSource: 'throw Error("never execute the proposed test")\r\n',
  reviewer: 'review-1', reviewHours: 48,
};
const { repo, repositoryId, base, issue } = plan;
const candidate = { issue, url: 'https://github.com/' + repo + '/issues/' + issue, status: 'draft', title: 'Outside text' };
const check = { name: 'npm', run: 'npm test' };
const preview = { repo, repositoryId, base, permission: 'ADMIN', checks: [check], candidates: [candidate] };

function fixture(t) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-kit-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const tree = 'b'.repeat(40), sha = 'c'.repeat(40);
  const manifest = Buffer.from(JSON.stringify({ scripts: { test: 'never execute repository data' } }));
  const target = {
    nameWithOwner: repo, databaseId: repositoryId, visibility: 'PUBLIC', viewerPermission: 'ADMIN',
    isArchived: false, isDisabled: false, defaultBranchRef: { name: 'main', target: { oid: base, tree: { oid: tree } } },
    repositoryTopics: { nodes: [], pageInfo: { hasNextPage: false } },
  };
  const item = {
    number: issue, url: candidate.url, state: 'OPEN', title: candidate.title, author: { login: 'reporter' },
    labels: { nodes: [{ name: 'help wanted' }] }, assignees: { nodes: [] }, linkedPullRequests: { nodes: [] },
  };
  const listing = { sha: tree, truncated: false, tree: [
    { path: 'package.json', mode: '100644', type: 'blob', size: manifest.length, sha },
  ] };
  // No other programs in PATH. Fail on anything except read-only discovery.
  fs.writeFileSync(path.join(cwd, 'gh'), [
    '#!/bin/sh',
    'if [ "$1 $2" = "api -X" ]; then',
    '  [ -n "$WRITES" ] && [ "$GH_HOST" = github.com ] || exit 1',
    '  [ "$3" = GET ] || while read -r _; do :; done',
    '  echo "$3 $4" >> "$WRITES"',
    '  case "$3 $4" in',
    '    "GET repos/serg1210/swarm/commits/main") printf \'{"sha":"%s"}\' ' + 'd'.repeat(40) + ' ;;',
    '    "GET repos/' + repo + '") printf \'{"id":%s,"default_branch":"main","owner":{"type":"%s","id":5}}\' ' + repositoryId + ' "${OWNER_TYPE:-User}" ;;',
    '    "GET user") printf \'{"id":%s}\' "${VIEWER:-6}" ;;',
    '    "POST repos/' + repo + '/pulls") [ -z "$NO_PULLS" ] || exit 1; printf \'{"html_url":"https://github.com/' + repo + '/pull/3"}\' ;;',
    '    "GET repos/' + repo + '/pulls?"*) printf "[]" ;;',
    '    "DELETE "*) ;;',
    '    *) printf \'{"sha":"s","tree":{"sha":"t"}}\' ;;',
    '  esac',
    '  exit 0',
    'fi',
    '[ "$1 $2 $3" = "api --hostname github.com" ] || exit 1',
    'case "$4 $5 $6" in',
    '  "graphql -f query=query Target("*) printf "%s" "$TARGET" ;;',
    '  "graphql -f query=query Candidates("*) printf "%s" "$ISSUES" ;;',
    '  "--method GET repos/' + repo + '/git/trees/' + tree + '?recursive=1") printf "%s" "$TREE" ;;',
    '  "--method GET repos/' + repo + '/git/blobs/' + sha + '") printf "%s" "$BLOB" ;;',
    '  *) exit 1 ;;',
    'esac', '',
  ].join('\n'), { mode: 0o755 });
  const file = path.join(cwd, 'plan.json');
  fs.writeFileSync(file, JSON.stringify({ ...plan, preview, status: 'ready', verify: ['never execute plan data'] }));
  function run(args, { permission = 'ADMIN', assigned = false, env: extra = {} } = {}) {
    const metadata = { ...target, viewerPermission: permission };
    const nodes = [assigned ? { ...item, assignees: { nodes: [{ login: 'other' }] } } : item];
    const issues = { nodes, pageInfo: { hasNextPage: false } };
    const env = {
      PATH: cwd, HOME: cwd, SWARM_HOME: path.join(cwd, 'home'), SWARM_NO_AUTO_UPDATE: '1',
      TARGET: JSON.stringify({ data: { repository: metadata } }),
      ISSUES: JSON.stringify({ data: { repository: { ...metadata, issues } } }),
      TREE: JSON.stringify(listing), BLOB: JSON.stringify({ sha, encoding: 'base64', content: manifest.toString('base64') }),
      ...extra,
    };
    return spawnSync(process.execPath, [bin, 'adopt', repo, ...args], { cwd, env, encoding: 'utf8', timeout: 15000 });
  }
  return { cwd, file, run };
}

const flags = ['--plan', 'plan.json', '--json'];

test('setup prints only a draft and checklist, then refuses stale eligibility and lost access', t => {
  const { cwd, file, run } = fixture(t);
  const before = fs.readFileSync(file);
  const result = run(flags);
  assert.equal(result.status, 0, result.stderr);
  const kit = JSON.parse(result.stdout);
  assert.deepEqual(kit, adoptionKit(preview, plan));
  assert.doesNotMatch(result.stdout, /Outside text|reporter|repository data|plan data/);
  assert.match(kit.nextSteps.join(' '), /offline.*reviewer.*pinned CI.*branch protections.*setup PR.*ready.*swarm lint.*swarm sync.*listing/i);
  for (const [patch, reason] of [[{ assigned: true }, /issue unavailable/i], [{ permission: 'WRITE' }, /ADMIN/]]) {
    const stopped = run(flags, patch);
    assert.notEqual(stopped.status, 0);
    assert.match(stopped.stderr, reason);
    assert.equal(stopped.stdout, '');
  }
  assert.deepEqual(fs.readFileSync(file), before);
  assert.deepEqual(fs.readdirSync(cwd).sort(), ['gh', 'plan.json']);

  // The test, never the command, writes the proposal to a temporary checkout.
  fs.mkdirSync(path.join(cwd, '.swarm/projects/core/tasks'), { recursive: true });
  for (const [name, text] of Object.entries(kit.files)) fs.writeFileSync(path.join(cwd, name), text);
  assert.deepEqual(lintRepo(cwd), []);
  const projects = loadProjects(cwd);
  const [row] = openTasks(projects, cwd, new Map());
  assert.equal(row.state, 'draft');
  assert.deepEqual(row.task.paths, plan.paths);
  assert.equal(row.task.reviewHours, 48);
  assert.deepEqual(row.project.review, { quorum: 1, ownerMayApprove: false, tiers: [{ paths: ['.github/**', '.swarm/projects/*/project.json'], quorum: 2 }] });
  assert.equal(row.project.sandbox.network, false);
  assert.equal(kit.files['.swarm/projects/core/tasks/issue-9.test.mjs'], plan.testSource);
});

test('incomplete flags and unreadable plans fail without printing private data', t => {
  const { run, file } = fixture(t);
  for (const args of [['--plan'], ['--plan', 'plan.json'], ['--plan', '--json'], ['--plan=', '--json'],
    [...flags, '--plan', 'plan.json'], [...flags, '--force'], ['--plan', 'missing.json', '--json']]) {
    const result = run(args);
    assert.notEqual(result.status, 0);
    assert.equal(result.stdout, '');
  }
  fs.writeFileSync(file, 'private plan text');
  const invalid = run(flags);
  assert.notEqual(invalid.status, 0);
  assert.doesNotMatch(invalid.stderr, /private plan text/);
});

test('only complete, matching coordinates, draft, checks and maintainer fields are usable', () => {
  for (const bad of [{ repositoryId: '77' }, { repositoryId: 0 }, { base: 'A'.repeat(40) },
    { base: 'a'.repeat(39) }, { repo: 'org/pkg/..' }]) {
    assert.throws(() => adoptionKit({ ...preview, ...bad }, { ...plan, ...bad }));
  }
  for (const bad of [{ checks: [check, check] }, { checks: [{ ...check, network: true }] },
    { candidates: null }, { candidates: [candidate, candidate] }, { candidates: [{ ...candidate, status: 'ready' }] }]) {
    assert.throws(() => adoptionKit({ ...preview, ...bad }, plan));
  }
  for (const bad of [{ reviewer: undefined }, { reviewHours: 25 }, { reviewer: 'x\nstatus: ready' },
    { paths: ['src/../x.js'] }, { testSource: '\ud800' }, { testSource: '\0' }, { acceptance: [] }]) {
    assert.throws(() => adoptionKit(preview, { ...plan, ...bad }));
  }
});

test('one command opens a draft setup pull request that offers nothing until a task is readied', async t => {
  const { cwd, run } = fixture(t);
  const pin = 'd'.repeat(40);
  const kit = setupPull(preview, pin);
  assert.deepEqual(Object.keys(kit.files), ['.swarm/projects/core/project.json', '.swarm/projects/core/tasks/issue-9-' +
    Object.keys(kit.files)[1].split('issue-9-')[1]]);
  // The description carries issue numbers and fixed text only, plus a prefilled pinned check.
  assert.doesNotMatch(kit.body, /Outside text/);
  assert.match(kit.body, /draft tasks for #9/);
  const check = new URL(kit.body.match(/\]\((https:\/\/github\.com\/org\/pkg\/new\/swarm-setup\?[^)]+)\)/)[1]);
  assert.equal(check.searchParams.get('filename'), '.github/workflows/swarm-verify.yml');
  assert.match(check.searchParams.get('value'), new RegExp('npx -y github:serg1210/swarm#' + pin + ' ci --cwd pr --base "\\$BASE_SHA"'));
  // The verifier starts outside the pull request's checkout, so a submitted .npmrc cannot configure it.
  assert.match(check.searchParams.get('value'), /head\n {10}path: pr\n/);
  assert.match(check.searchParams.get('value'), /contents: read/);
  // The review gate comes as two more files, pinned to the same commit as the check.
  const added = Object.fromEntries([...kit.body.matchAll(/\]\((https:\/\/github\.com\/org\/pkg\/new\/swarm-setup\?[^)]+)\)/g)]
    .map(m => new URL(m[1]).searchParams).map(q => [q.get('filename'), q.get('value')]));
  assert.deepEqual(Object.keys(added), ['.github/workflows/swarm-verify.yml', '.github/workflows/swarm-review.yml', '.github/workflows/swarm-review-event.yml']);
  const policy = added['.github/workflows/swarm-review.yml'];
  assert.deepEqual(Object.values(added).join('\n').match(/swarm#[a-f0-9]+/g), Array(3).fill('swarm#' + pin));
  // npm 10, which Node 22 ships, fails on `npx github:owner/repo#<full commit>`.
  assert.deepEqual(Object.values(added).join('\n').match(/node-version: .*/g), Array(3).fill('node-version: 24'));
  assert.deepEqual(policy.match(/^\s+run: .*$/gm).map(line => line.trim()), ['run: npx -y github:serg1210/swarm#' + pin + ' review-status targets',
    'run: npx -y github:serg1210/swarm#' + pin + ' review-status "$NUMBER" --cwd base']);
  // It reads its rules from the default branch and never checks out a pull request. Only the job that judges may write a status.
  assert.match(policy, /ref: refs\/heads\/\$\{\{ github\.event\.repository\.default_branch \}\}\n {10}path: base\n {10}persist-credentials: false\n/);
  // Everything the policy executes, every permission it holds and every condition it runs under.
  const lines = pattern => policy.split('\n').map(line => pattern.exec(line)?.[1].trim()).filter(Boolean);
  assert.deepEqual(lines(/^\s*(?:- )?((?:run|uses|shell|container|working-directory|repository):.*)$/), ['uses: actions/setup-node@v4',
    'run: npx -y github:serg1210/swarm#' + pin + ' review-status targets', 'uses: actions/checkout@v4', 'uses: actions/setup-node@v4',
    'run: npx -y github:serg1210/swarm#' + pin + ' review-status "$NUMBER" --cwd base']);
  assert.deepEqual(lines(/^\s+([a-z-]+: (?:read|write|read-all|write-all))$/), ['contents: read', 'pull-requests: read', 'contents: read', 'pull-requests: read', 'statuses: write']);
  assert.deepEqual(lines(/^\s+(if: .*|\(github\..*)$/), ['if: >-', "(github.event_name != 'issue_comment' || github.event.issue.pull_request) &&",
    "(github.event_name != 'push' || github.ref == format('refs/heads/{0}', github.event.repository.default_branch))", "if: needs.select.outputs.numbers != '[]'"]);
  // No setting reaches Node or npm from the workflow, and the pin is what runs even where a newer release is staged.
  assert.deepEqual(lines(/^\s+([A-Z_]+): /), ['GH_TOKEN', 'SWARM_NO_AUTO_UPDATE', 'GH_TOKEN', 'NUMBER', 'SWARM_NO_AUTO_UPDATE']);
  assert.equal(Object.values(added).join('\n').match(/SWARM_NO_AUTO_UPDATE: '1'\n/g).length, 3);
  assert.doesNotMatch(policy, /refs\/pull|head\.sha|head_ref|pull_request_target|\n {2}pull_request:/);
  assert.equal(policy.match(/statuses: write/g).length, 1);
  assert.ok(policy.indexOf('statuses: write') > policy.indexOf('\n  evaluate:'));
  assert.match(policy, /workflows: \[swarm-review-event\]/);
  assert.match(added['.github/workflows/swarm-review-event.yml'], /^name: swarm-review-event\n[\s\S]*\npermissions: \{\}\n/);
  // The same three files are committed when the login may write workflows; then the description links none.
  assert.deepEqual(kit.workflows, added);
  assert.doesNotMatch(kit.bodyCommitted, /\/new\/swarm-setup/);
  assert.match(kit.bodyCommitted, /Read the three workflows/);
  for (const body of [kit.body, kit.bodyCommitted]) {
    assert.match(body, /After merging, run `npx github:serg1210\/swarm adopt org\/pkg --require-checks`/);
    assert.match(body, /In an organisation’s repository no account is the owner/);
  }
  // The manifest it writes asks for a second approval on the gate's own rules.
  const core = JSON.parse(kit.files['.swarm/projects/core/project.json']);
  assert.equal(policyFor([{ filename: 'src/a.js' }], { core }).need, 1);
  for (const filename of ['.github/workflows/swarm-review.yml', '.swarm/projects/core/project.json']) assert.equal(policyFor([{ filename }], { core }).need, 2);
  assert.deepEqual(core.review, { quorum: 1, ownerMayApprove: false, tiers: [{ paths: ['.github/**', '.swarm/projects/*/project.json'], quorum: 2 }] });
  // Someone setting up their own personal repository can pass the gate alone; nothing else in the kit changes.
  const solo = setupPull(preview, pin, { solo: true });
  assert.deepEqual(JSON.parse(solo.files['.swarm/projects/core/project.json']).review, { ...core.review, ownerMayApprove: true, ownerAgentReview: true });
  assert.deepEqual(solo.workflows, kit.workflows);
  assert.match(solo.body, /your own approval counts \(`ownerMayApprove`\)/);
  assert.match(solo.body, /On your own pull request, .* on someone else’s it needs two approvals/);
  assert.doesNotMatch(kit.body, /your own approval counts/);

  fs.mkdirSync(path.join(cwd, '.swarm/projects/core/tasks'), { recursive: true });
  for (const [name, text] of Object.entries(kit.files)) fs.writeFileSync(path.join(cwd, name), text);
  assert.deepEqual(lintRepo(cwd), []);
  const rows = openTasks(loadProjects(cwd), cwd, new Map());
  assert.deepEqual(rows.map(r => r.state), ['draft']);
  assert.equal(rows[0].task.title, 'Outside text');

  const calls = [];
  const api = async (method, endpoint, body) => {
    calls.push([method, endpoint]);
    if (endpoint === 'repos/org/pkg') return { id: preview.repositoryId, default_branch: 'trunk' };
    if (endpoint.endsWith('/git/commits/' + base)) return { tree: { sha: 't0' } };
    if (endpoint.endsWith('/git/trees')) {
      assert.equal(body.base_tree, 't0');
      if (body.tree.length === 5 && noWorkflowScope) throw new Error('gh: Not Found (HTTP 404)');
      assert.equal(body.tree.length, noWorkflowScope ? 2 : 5);
      return { sha: 't1' };
    }
    if (endpoint.endsWith('/git/commits')) { assert.deepEqual(body.parents, [base]); return { sha: 'c1' }; }
    if (endpoint.endsWith('/git/refs')) { assert.deepEqual(body, { ref: 'refs/heads/swarm-setup', sha: 'c1' }); return {}; }
    assert.deepEqual({ ...body, body: null }, { title: 'Set up Swarm', body: null, head: 'swarm-setup', base: 'trunk', draft: true });
    sentBody = body.body;
    return { html_url: 'https://github.com/org/pkg/pull/3' };
  };
  let noWorkflowScope = false, sentBody;
  // The workflows are committed with the project, and the description links nothing to add.
  assert.equal(await openSetupPull(kit, api), 'https://github.com/org/pkg/pull/3');
  assert.equal(sentBody, kit.bodyCommitted);
  assert.equal(kit.committed, true);
  assert.deepEqual(calls.filter(c => c[1].endsWith('/git/trees')).length, 1);
  // GitHub refuses workflow files from a login without the workflow scope: the links add them instead.
  noWorkflowScope = true; calls.length = 0;
  assert.equal(await openSetupPull(kit, api), 'https://github.com/org/pkg/pull/3');
  assert.equal(sentBody, kit.body);
  assert.equal(kit.committed, false);
  assert.deepEqual(calls.filter(c => c[1].endsWith('/git/trees')).length, 2);
  noWorkflowScope = false;
  assert.equal(calls.at(-1)[1], 'repos/org/pkg/pulls');
  // An existing setup branch stops before any pull request is opened.
  const taken = async (m, e, b) => e.endsWith('/git/refs') ? Promise.reject(Error('422')) : api(m, e, b);
  calls.length = 0;
  await assert.rejects(openSetupPull(kit, taken), /swarm-setup branch.*already exists/);
  assert.ok(!calls.some(c => c[1].endsWith('/pulls')));
  // A repository that is no longer the previewed one gets no write at all.
  calls.length = 0;
  await assert.rejects(openSetupPull(kit, async (m, e) => { calls.push([m, e]); return { id: 1 }; }), /changed since the preview/);
  assert.deepEqual(calls, [['GET', 'repos/org/pkg']]);
  // A pull request that cannot be opened takes its new branch away, so a retry starts clean.
  const refusedWith = found => async (m, e, b) => e.endsWith('/pulls') ? Promise.reject(Error('422'))
    : e.includes('/pulls?') ? (assert.equal(e, 'repos/org/pkg/pulls?state=open&head=org:swarm-setup'), found())
    : m === 'DELETE' ? (calls.push([m, e]), null) : api(m, e, b);
  let looks = 0;
  await assert.rejects(openSetupPull(kit, refusedWith(() => (looks++, [])), 0), /422/);
  assert.equal(looks, 2, 'looked twice before removing the branch');
  assert.deepEqual(calls.at(-1), ['DELETE', 'repos/org/pkg/git/refs/heads/swarm-setup']);
  // The call failed but GitHub did open it: its link is returned and its branch is kept.
  calls.length = 0;
  const existing = { html_url: 'https://github.com/org/pkg/pull/4', head: { ref: 'swarm-setup', sha: 'c1' } };
  assert.equal(await openSetupPull(kit, refusedWith(() => [existing]), 0), existing.html_url);
  // The list trails the new pull request: the second look finds it.
  looks = 0;
  assert.equal(await openSetupPull(kit, refusedWith(() => looks++ ? [existing] : []), 0), existing.html_url);
  // A pull request for another commit is not this one, even from a branch of the same name in a fork.
  const other = { html_url: 'https://github.com/org/pkg/pull/9', head: { ref: 'swarm-setup', sha: 'f0' } };
  assert.equal(await openSetupPull(kit, refusedWith(() => [other, existing]), 0), existing.html_url);
  assert.ok(!calls.some(c => c[0] === 'DELETE'));
  await assert.rejects(openSetupPull(kit, refusedWith(() => [other]), 0), /422/);
  assert.deepEqual(calls.splice(0).at(-1), ['DELETE', 'repos/org/pkg/git/refs/heads/swarm-setup']);
  // Unknown keeps the branch, and the message carries the reason the pull request could not be opened.
  await assert.rejects(openSetupPull(kit, refusedWith(() => Promise.reject(Error('offline'))), 0),
    error => /Could not open the pull request \(422\), or confirm that none was opened/.test(error.message) && error.cause?.message === '422');
  looks = 0; // also when only the second look fails
  await assert.rejects(openSetupPull(kit, refusedWith(() => looks++ ? Promise.reject(Error('offline')) : []), 0), /confirm that none was opened/);
  assert.ok(!calls.some(c => c[0] === 'DELETE'));

  assert.throws(() => setupPull({ ...preview, permission: 'WRITE' }, pin), /ADMIN/);
  assert.throws(() => setupPull({ ...preview, checks: [] }, pin), /No test command/);
  assert.throws(() => setupPull(preview, 'main'), /Incomplete preview/);
  assert.match(setupPull({ ...preview, candidates: [] }, pin).body, /Add a first task/);
  // Read-only GitHub access in this fixture: the command stops at the first write it cannot make.
  for (const args of [['--open-pr', '--plan', 'plan.json', '--json'], ['--open-pr']]) {
    const result = run(args);
    assert.notEqual(result.status, 0);
    assert.equal(result.stdout, '');
  }
  // With write access the command itself makes the calls, in order, on github.com only.
  const log = path.join(cwd, 'writes.log');
  const opened = run(['--open-pr', '--json'], { env: { WRITES: log, GH_HOST: 'ghe.example' } });
  assert.equal(opened.status, 0, opened.stderr);
  assert.equal(JSON.parse(opened.stdout).url, 'https://github.com/org/pkg/pull/3');
  // The list names what the pull request holds: here the workflows were committed with it.
  assert.equal(JSON.parse(opened.stdout).files.filter(f => f.startsWith('.github/workflows/')).length, 3);
  // An administrator who is not the owner gets the two-person rules. Only the personal owner gets the solo ones.
  assert.equal(JSON.parse(opened.stdout).solo, false);
  assert.equal(JSON.parse(run(['--open-pr', '--json'], { env: { WRITES: path.join(cwd, 'solo.log'), VIEWER: '5' } }).stdout).solo, true);
  assert.equal(JSON.parse(run(['--open-pr', '--json'], { env: { WRITES: path.join(cwd, 'org.log'), VIEWER: '5', OWNER_TYPE: 'Organization' } }).stdout).solo, false);
  assert.deepEqual(fs.readFileSync(log, 'utf8').trim().split('\n'), [
    'GET repos/org/pkg', 'GET user', 'GET repos/serg1210/swarm/commits/main', 'GET repos/org/pkg', 'GET repos/org/pkg/git/commits/' + base,
    'POST repos/org/pkg/git/trees', 'POST repos/org/pkg/git/commits', 'POST repos/org/pkg/git/refs', 'POST repos/org/pkg/pulls',
  ]);
  fs.rmSync(log);
  // The rule command reads first and stops without writing: this fixture's login is not shown as an administrator.
  const rule = run(['--require-checks', '--json'], { env: { WRITES: log } });
  assert.match(rule.stderr, /Requiring checks takes GitHub ADMIN access/);
  assert.deepEqual(fs.readFileSync(log, 'utf8').trim().split('\n'), ['GET repos/org/pkg']);
  assert.match(run(['--require-checks', '--open-pr']).stderr, /Use swarm adopt/);
  for (const flag of ['--require-checks=no', '--open-pr=false']) assert.match(run([flag]).stderr, /without a value/);
  fs.rmSync(log);
  assert.notEqual(run(['--open-pr'], { env: { WRITES: log, NO_PULLS: '1' } }).status, 0);
  assert.equal(fs.readFileSync(log, 'utf8').trim().split('\n').at(-1), 'DELETE repos/org/pkg/git/refs/heads/swarm-setup');
});

test('requiring the checks waits for the gate to be on the default branch and never adds a second rule', async () => {
  const onBranch = new Set(['.github/workflows/swarm-verify.yml', '.github/workflows/swarm-review.yml', '.github/workflows/swarm-review-event.yml']);
  const state = { admin: true, rules: [], posts: [], actions: { enabled: true }, manifest: true };
  const api = async (method, endpoint, body) => {
    if (endpoint === 'repos/org/pkg') return { default_branch: 'trunk', allow_merge_commit: false, permissions: { admin: state.admin } };
    if (endpoint.includes('/contents/')) {
      assert.match(endpoint, /\?ref=trunk$/);
      const file = endpoint.split('/contents/')[1].split('?')[0];
      if (file === '.swarm/projects/core/project.json' ? !state.manifest : file !== '.swarm/projects' && !onBranch.has(file)) throw new Error('gh: Not Found (HTTP 404)');
      return [{ type: 'file', name: 'README.md' }, { type: 'dir', name: 'core' }];
    }
    if (endpoint === 'repos/org/pkg/actions/permissions') { if (!state.actions) throw new Error('gh: Forbidden (HTTP 403)'); return state.actions; }
    const page = /^repos\/org\/pkg\/rulesets\?per_page=100&page=(\d+)$/.exec(endpoint);
    if (method === 'GET' && page) return state.rules.slice((page[1] - 1) * 100, page[1] * 100);
    if (method === 'GET' && endpoint === 'repos/org/pkg/rulesets/7') return state.full;
    assert.deepEqual([method, endpoint], ['POST', 'repos/org/pkg/rulesets']);
    state.posts.push(body);
    return { id: 7 };
  };
  assert.deepEqual(await requireChecks('org/pkg', api), { id: 7, created: true, mergeCommits: false });
  const [rule] = state.posts;
  assert.equal(rule.enforcement, 'active');
  assert.deepEqual(rule.bypass_actors, []);
  assert.deepEqual(rule.conditions, { ref_name: { include: ['~DEFAULT_BRANCH'], exclude: [] } });
  assert.deepEqual(rule.rules.map(r => r.type), ['deletion', 'non_fast_forward', 'pull_request', 'required_status_checks']);
  // Only a workflow in the repository can report the two checks: a status posted by a person's token does not count.
  assert.deepEqual(rule.rules[3].parameters.required_status_checks, [{ context: 'verify', integration_id: 15368 }, { context: 'swarm-review', integration_id: 15368 }]);
  // GitHub's own approvals stay at zero, or someone alone in a repository could never merge; swarm merge makes merge commits.
  assert.equal(rule.rules[2].parameters.required_approving_review_count, 0);
  assert.ok(rule.rules[2].parameters.allowed_merge_methods.includes('merge'));
  assert.equal(rule.rules[3].parameters.strict_required_status_checks_policy, false);
  // Run again, it finds its rule, even past the first page of the list, and writes nothing.
  state.rules = [...Array.from({ length: 100 }, (_, i) => ({ id: 100 + i, name: rule.name + ' ' + i })), { id: 7, name: rule.name }];
  state.full = rule;
  assert.deepEqual(await requireChecks('org/pkg', api), { id: 7, created: false, mergeCommits: false });
  // A rule of that name that is off, or no longer requires a check, is reported and left alone.
  state.full = { ...rule, enforcement: 'disabled' };
  await assert.rejects(requireChecks('org/pkg', api), /exists but is not active\. Nothing was changed/);
  state.full = { ...rule, rules: [rule.rules[2], { type: 'required_status_checks', parameters: { required_status_checks: [{ context: 'verify' }] } }] };
  await assert.rejects(requireChecks('org/pkg', api), /does not require `swarm-review`/);
  // So is one that does not protect the default branch: another branch, tags, the branch excluded, or a bypass.
  const ref = (include, exclude = []) => ({ ref_name: { include, exclude } });
  for (const [change, why] of [[{ conditions: ref(['refs/heads/release']) }, /does not cover trunk/], [{ target: 'tag' }, /does not cover trunk/],
    [{ conditions: ref(['~ALL'], ['refs/heads/trunk']) }, /does not cover trunk/], [{ bypass_actors: [{ actor_type: 'RepositoryRole', actor_id: 5 }] }, /bypass/]]) {
    state.full = { ...rule, ...change };
    await assert.rejects(requireChecks('org/pkg', api), why);
  }
  for (const conditions of [ref(['refs/heads/trunk']), ref(['~ALL'])]) {
    state.full = { ...rule, conditions, bypass_actors: undefined }; // an inherited rule may not show its bypass list
    assert.equal((await requireChecks('org/pkg', api)).created, false);
  }
  assert.equal(state.posts.length, 1);
  // With Actions off nothing could report the checks. A login that cannot read the setting is not refused.
  state.rules = []; state.actions = { enabled: false };
  await assert.rejects(requireChecks('org/pkg', api), /GitHub Actions is turned off/);
  state.actions = null;
  assert.equal((await requireChecks('org/pkg', api)).created, true);
  state.posts.pop(); state.actions = { enabled: true };
  // A projects folder with no manifest in it is not a project.
  state.manifest = false;
  await assert.rejects(requireChecks('org/pkg', api), /project\.json is not on trunk yet/);
  state.manifest = true;
  assert.equal(state.posts.length, 1);
  // Before the setup pull request is merged the rule would block every merge, that one included.
  state.rules = [];
  for (const missing of [...onBranch]) {
    onBranch.delete(missing);
    await assert.rejects(requireChecks('org/pkg', api), /is not on trunk yet\. Merge the setup pull request first/);
    onBranch.add(missing);
  }
  state.admin = false;
  await assert.rejects(requireChecks('org/pkg', api), /ADMIN/);
  await assert.rejects(requireChecks('not a repo', api), /owner\/name/);
  assert.equal(state.posts.length, 1);
});
