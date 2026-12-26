import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-issue-flow-'));
process.env.SWARM_HOME = path.join(home, 'swarm');
// Progress lines go to stderr: on stdout they can corrupt the results `node --test` reads there.
const { setLogSink } = await import('../src/util.mjs');
setLogSink((line) => process.stderr.write(line + '\n'));
const { proposeIssueTask, proposeFinding, draftFiles, canDraft, draftSlotAvailable } = await import('../src/issue-tasks.mjs');
const { countOutcome, sessionCounts } = await import('../src/run-result.mjs');
const { loadProject } = await import('../src/project.mjs');

const sh = (cwd, cmd, ...args) => spawnSync(cmd, args, { cwd, encoding: 'utf8' });
const git = (cwd, ...args) => assert.equal(sh(cwd, 'git', '-c', 'user.email=t@t', '-c', 'user.name=t', ...args).status, 0, args.join(' '));

function upstream() {
  const src = fs.mkdtempSync(path.join(home, 'src-'));
  fs.mkdirSync(path.join(src, '.swarm/projects/core/tasks'), { recursive: true });
  fs.mkdirSync(path.join(src, 'src'));
  fs.writeFileSync(path.join(src, '.swarm/projects/core/project.json'), JSON.stringify({ name: 'Core', verify: [{ name: 'unit', run: 'true' }] }));
  fs.writeFileSync(path.join(src, 'src/add.mjs'), 'export const add = (a, b) => a - b;\n');
  git(src, 'init', '-q');
  git(src, 'add', '-A');
  git(src, 'commit', '-qm', 'base');
  return { repo: { slug: path.basename(src), url: src }, mirror: { dir: src, branch: 'main', projects: [loadProject(src, 'core')], base: sh(src, 'git', 'rev-parse', 'HEAD').stdout.trim() } };
}

const spec = { title: 'Add numbers', outcome: 'add() returns the sum', goal: 'Make add() add.', acceptance: ['add(2, 3) is 5'], paths: ['src/add.mjs'] };
const failing = "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { add } from '../../../../src/add.mjs';\ntest('adds', () => assert.equal(add(2, 3), 5));\n";
const passing = failing.replace('add(2, 3), 5', 'add(3, 3), 0');

function agent(write) {
  return { name: 'fake', runAgent: async ({ cwd, prompt }) => {
    assert.match(prompt, /Do not fix the issue/);
    write(cwd);
    return { ok: true, usage: { costUsd: 0.1 } };
  } };
}

function board(base) {
  const calls = [];
  // The work folder is removed once the pull request is open: read what would be pushed now.
  const proposeTask = async ({ workDir, task }) => {
    calls.push({ task, changed: sh(workDir, 'git', 'diff', '--name-only', `${base}..HEAD`).stdout.trim().split('\n').sort(), message: sh(workDir, 'git', 'log', '-1', '--format=%B').stdout, clean: sh(workDir, 'git', 'status', '--porcelain').stdout });
    return { id: 5, where: 'https://github.com/acme/tools/pull/5' };
  };
  return {
    calls, repo: 'acme/tools', repoPath: 'repos/acme/tools', proposeTask,
    async api(method, url) {
      assert.equal(method, 'GET');
      if (url.includes('/issues?')) return [issue];
      if (url.includes('/pulls?')) return [];
      if (url.endsWith('/commits/main')) return { sha: base };
      throw Error('Unexpected URL ' + url);
    },
  };
}

const files = draftFiles('core', 7);
const issue = { number: 7, state: 'open', locked: false, assignees: [], labels: [], author_association: 'OWNER', title: 'add() subtracts', body: 'Please fix add.', html_url: 'https://github.com/acme/tools/issues/7' };
const opts = { sandbox: 'none', budgetUsd: 1, timeoutMinutes: 1 };
const writeDraft = (test, extra = () => {}) => agent((cwd) => {
  fs.mkdirSync(path.join(cwd, path.dirname(files.test)), { recursive: true });
  fs.writeFileSync(path.join(cwd, files.spec), JSON.stringify(spec));
  fs.writeFileSync(path.join(cwd, files.test), test);
  extra(cwd);
});

test.after(() => fs.rmSync(home, { recursive: true, force: true }));

test('an issue becomes a task pull request whose check fails on the current code', async () => {
  const { repo, mirror } = upstream();
  const b = board(mirror.base);
  const project = loadProject(mirror.dir, 'core');
  const res = await proposeIssueTask({ repo, mirror, board: b, runner: writeDraft(failing), project, issue, opts });
  assert.equal(res.status, 'proposed');
  const total = sessionCounts();
  countOutcome(total, res.status);
  assert.deepEqual(total, { used: 1, proposed: 1, previews: 0, submitted: 0, failed: 0, held: 0 });
  assert.equal(res.where, 'https://github.com/acme/tools/pull/5');
  assert.equal(b.calls.length, 1);
  const { task, changed, message, clean } = b.calls[0];
  assert.equal(task.ref, 'core/issue-7');
  // One commit on top of the base: the task and its check, nothing else, and no fix.
  assert.deepEqual(changed, [files.test, files.task].sort());
  assert.equal(clean, '');
  assert.match(message, /Refs #7/);
});

test('a draft whose check already passes is not proposed', async () => {
  const { repo, mirror } = upstream();
  const b = board(mirror.base);
  const res = await proposeIssueTask({ repo, mirror, board: b, runner: writeDraft(passing), project: loadProject(mirror.dir, 'core'), issue, opts });
  assert.equal(res.status, 'failed');
  assert.match(res.reason, /proves nothing/);
  assert.equal(b.calls.length, 0);
});

test('a drafting agent that also edits the code is not proposed', async () => {
  const { repo, mirror } = upstream();
  const b = board(mirror.base);
  const sneaky = writeDraft(failing, (cwd) => fs.writeFileSync(path.join(cwd, 'src/add.mjs'), 'export const add = (a, b) => a + b;\n'));
  const res = await proposeIssueTask({ repo, mirror, board: b, runner: sneaky, project: loadProject(mirror.dir, 'core'), issue, opts });
  assert.equal(res.status, 'failed');
  assert.match(res.reason, /other than the task and its check: src\/add\.mjs/);
  assert.equal(b.calls.length, 0);
});

test('preview, proposal and held work consume slots without submission credit', () => {
  const total = sessionCounts();
  for (const status of ['dry-run', 'proposed', 'held', 'submitted', 'failed', 'undrafted', 'lost-claim']) {
    countOutcome(total, status);
  }
  assert.deepEqual(total, { used: 6, proposed: 1, previews: 1, submitted: 1, failed: 2, held: 1 });
});

test('do not publish when the source changes, is reserved, or the base moves while drafting', async () => {
  const { repo, mirror } = upstream();
  for (const change of ['body', 'reserved', 'base', 'unavailable']) {
    const b = board(mirror.base);
    const api = b.api;
    b.api = async (method, url) => {
      if (change === 'unavailable') throw Error('unavailable');
      if (change === 'body' && url.includes('/issues?')) return [{ ...issue, body: 'Changed outcome' }];
      if (change === 'base' && url.endsWith('/commits/main')) return { sha: 'a'.repeat(40) };
      if (change === 'reserved' && url.includes('/pulls?')) {
        return [{ number: 42, title: 'Fix #7', body: null, head: { repo: { full_name: 'fork/tools' } } }];
      }
      return api(method, url);
    };
    const result = await proposeIssueTask({ repo, mirror, board: b, runner: writeDraft(failing), project: mirror.projects[0], issue, opts });
    assert.equal(result.status, 'failed', change);
    assert.equal(b.calls.length, 0, change);
  }
});

test('changes produced by a failing check are never included in a task proposal', async () => {
  const { repo, mirror } = upstream();
  const b = board(mirror.base);
  const runner = writeDraft("import fs from 'node:fs'; fs.writeFileSync('generated.txt', 'output');\n" + failing);
  const result = await proposeIssueTask({ repo, mirror, board: b, runner, project: mirror.projects[0], issue, opts });
  assert.equal(result.status, 'failed');
  assert.equal(b.calls.length, 0);
});

test('an exhausted claim allowance or a filtered open task is not an empty queue', () => {
  const { mirror } = upstream();
  const project = { id: 'core', limits: { claimsPerWorker: 1 }, tasks: [{ ref: 'core/x', id: 'x' }] };
  const claims = new Map([['core/x', [{ mine: true }]]]);
  assert.equal(canDraft(project, [], claims, mirror.dir), false);
  assert.equal(canDraft(project, [{ project, state: 'open' }], new Map(), mirror.dir), false);
  assert.equal(canDraft(project, [], new Map(), mirror.dir), true);
});

test('a blocked task or existing check without a source issue cannot be replaced by a draft', async () => {
  for (const file of [files.task, files.test, files.task.replace('issue-7.md', 'alias.md')]) {
    const { repo, mirror } = upstream();
    const data = file === files.test ? '// protected check' : '---\nid: issue-7\ntitle: Existing contract\nstatus: blocked\n---\nKeep this work.\n';
    fs.writeFileSync(path.join(mirror.dir, file), data);
    git(mirror.dir, 'add', '-A');
    git(mirror.dir, 'commit', '-qm', 'pre-existing task files');
    mirror.base = sh(mirror.dir, 'git', 'rev-parse', 'HEAD').stdout.trim();
    const project = loadProject(mirror.dir, 'core');
    mirror.projects = [project];
    assert.equal(draftSlotAvailable(mirror.dir, project, 7), false);
    assert.equal(draftSlotAvailable(mirror.dir, project, 8), true);
    const b = board(mirror.base);
    const result = await proposeIssueTask({ repo, mirror, board: b, runner: agent(() => assert.fail('spent quota')), project, issue, opts });
    assert.equal(result.status, 'failed');
    assert.equal(b.calls.length, 0);
  }
});

test('a second planner cannot update an existing task proposal branch', async () => {
  const { pushDraftBranch } = await import('../src/board/github.mjs');
  const { mirror } = upstream();
  const remote = path.join(mirror.dir, '..', 'drafts.git');
  const branch = 'swarm-task/core/issue-7';
  git(mirror.dir, 'init', '-q', '--bare', remote);
  git(mirror.dir, 'checkout', '-qb', branch);
  await pushDraftBranch(mirror.dir, remote, branch);
  git(mirror.dir, 'commit', '--allow-empty', '-qm', 'different proposal');
  await assert.rejects(pushDraftBranch(mirror.dir, remote, branch));
  assert.equal(sh(remote, 'git', 'rev-parse', branch).stdout.trim(), mirror.base);
});

test('no-output planning defers only this unchanged issue across selections and restarts', async () => {
  const { issueForDraft } = await import('../src/cli.mjs');
  const { draftHeld } = await import('../src/draft-holds.mjs');
  const { repo, mirror } = upstream();
  const b = board(mirror.base);
  const source = { ...issue, id: 401 };
  const later = { ...issue, id: 402, number: 8, html_url: 'https://github.com/acme/tools/issues/8' };
  b.api = async (_, url) => url.includes('/issues?') ? [source, later] : [];
  const context = { repo, mirror, board: b, project: mirror.projects[0], issue: source, opts };
  const select = () => issueForDraft(context, { project: 'core' });
  assert.equal((await select()).number, 7);
  let calls = 0;
  const runner = agent(() => calls++);
  const result = await proposeIssueTask({ ...context, runner });
  assert.match(result.reason, /deferred locally/);
  assert.equal(result.usage.costUsd, 0.1);
  assert.equal((await select()).number, 8);
  await proposeIssueTask({ ...context, runner });
  assert.equal(calls, 1);
  assert.equal(b.calls.length, 0);
  assert.ok(draftHeld(context));
  assert.ok(!draftHeld(context, Date.now() + 7 * 24 * 3600001));
  const child = sh(process.cwd(), process.execPath, '--input-type=module', '-e',
    "import { draftHeld } from '" + new URL('../src/draft-holds.mjs', import.meta.url).href +
    "'; process.exit(draftHeld(" + JSON.stringify({ board: { repo: b.repo }, mirror: { base: mirror.base }, project: { id: 'core' }, issue: source }) + ") ? 0 : 1)");
  assert.equal(child.status, 0, child.stderr);
  for (const change of [{ title: 'changed' }, { body: 'changed' }, { id: 403 }, { id: undefined }]) {
    assert.ok(!draftHeld({ ...context, issue: { ...source, ...change } }));
  }
  assert.ok(!draftHeld({ ...context, mirror: { ...mirror, base: 'a'.repeat(40) } }));
  assert.ok(!draftHeld({ ...context, project: { id: 'other' } }));
  assert.ok(!draftHeld({ ...context, board: { repo: 'new/tools' }, issue: { ...source, html_url: 'https://github.com/new/tools/issues/7' } }));
});

test('errors and verification failures never create a planning hold', async () => {
  const { draftHeld } = await import('../src/draft-holds.mjs');
  const { repo, mirror } = upstream();
  const context = { repo, mirror, board: board(mirror.base), project: mirror.projects[0], issue: { ...issue, id: 500 }, opts };
  const error = fields => ({ runAgent: async () => fields });
  for (const runner of [
    error({ ok: false, started: false, error: 'login' }),
    error({ ok: false, timedOut: true, error: 'timeout' }),
    error({ ok: false, started: true, error: 'runtime' }),
    writeDraft(passing),
    writeDraft("throw new Error('broken check')"),
    agent(cwd => fs.writeFileSync(path.join(cwd, files.spec), '{}')),
  ]) {
    const result = await proposeIssueTask({ ...context, runner });
    assert.equal(result.status, 'failed');
    assert.equal(draftHeld(context), false);
  }
  assert.equal(context.board.calls.length, 0);
});

test('the local abstention cache is bounded and contains no issue text', async () => {
  const { holdDraft } = await import('../src/draft-holds.mjs');
  for (let id = 1; id <= 130; id++) {
    assert.ok(holdDraft({ board: { repo: 'acme/tools' }, mirror: { base: 'a'.repeat(40) }, project: { id: 'core' }, issue: { ...issue, id } }));
  }
  const dir = path.join(process.env.SWARM_HOME, 'draft-holds');
  assert.equal(fs.readdirSync(dir).length, 128);
  for (const name of fs.readdirSync(dir)) {
    assert.match(name, /^[a-f0-9]{64}$/);
    assert.equal(fs.statSync(path.join(dir, name)).size, 0);
  }
});

test('a finding is filed only when its proof fails by assertion on the code as it is', async () => {
  const found = (proof) => ({ name: 'fake', runAgent: async ({ cwd }) => {
    fs.mkdirSync(path.join(cwd, '.swarm/projects/core/tasks'), { recursive: true });
    fs.writeFileSync(path.join(cwd, '.swarm-found.json'), JSON.stringify({ title: 'add() subtracts', problem: 'add(2, 3) returns -1 and should return 5, in src/add.mjs.' }));
    fs.writeFileSync(path.join(cwd, '.swarm/projects/core/tasks/found.test.mjs'), proof);
    return { ok: true, usage: { costUsd: 0.1 } };
  } });
  const file = async (proof) => {
    const { repo, mirror } = upstream();
    const b = board(mirror.base), posted = [];
    const api = async (method, url, body) => (method === 'POST' && url.endsWith('/issues')
      ? (posted.push(body), { html_url: 'https://github.com/acme/tools/issues/9', number: 9 }) : b.api(method, url));
    const res = await proposeFinding({ repo, mirror, board: { ...b, api }, identity: { id: 'w1' }, runner: found(proof), project: loadProject(mirror.dir, 'core'), opts });
    return { res, posted };
  };
  const proved = await file(failing);
  assert.equal(proved.res.status, 'found', proved.res.reason);
  assert.equal(proved.posted.length, 1);
  assert.match(proved.posted[0].body, /assert\.equal\(add\(2, 3\), 5\)/);
  // A proof that crashes proves nothing, even when it prints what a failed assertion looks like.
  const forged = failing.replace("test('adds', () => assert.equal(add(2, 3), 5));",
    `console.log("not ok 1 - adds\\n  ---\\n  code: 'ERR_ASSERTION'\\n  ...");\ntest('adds', () => { add(2, 3); throw new Error('crash'); });`);
  assert.notEqual(forged, failing);
  const refused = await file(forged);
  assert.equal(refused.res.status, 'failed');
  assert.match(refused.res.reason, /proves nothing/);
  assert.equal(refused.posted.length, 0);
});
