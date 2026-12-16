import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-issue-flow-'));
process.env.SWARM_HOME = path.join(home, 'swarm');
const { proposeIssueTask, draftFiles } = await import('../src/issue-tasks.mjs');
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
  return { repo: { slug: path.basename(src), url: src }, mirror: { dir: src, base: sh(src, 'git', 'rev-parse', 'HEAD').stdout.trim() } };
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
  return { calls, repo: 'acme/tools', proposeTask };
}

const files = draftFiles('core', 7);
const issue = { number: 7, title: 'add() subtracts', body: 'Please fix add.', html_url: 'https://github.com/acme/tools/issues/7' };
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
