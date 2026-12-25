import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const prove = await import('../../../../src/prove.mjs').catch((err) => {
  if (err.code !== 'ERR_MODULE_NOT_FOUND') throw err;
  return {};
});
const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-prove-test-')));
const scratch = path.join(base, 'tmp'); // every temporary copy must be made and removed here
fs.mkdirSync(scratch);
const oldTmp = process.env.TMPDIR;
process.env.TMPDIR = scratch;
test.after(() => {
  if (oldTmp === undefined) delete process.env.TMPDIR;
  else process.env.TMPDIR = oldTmp;
  fs.rmSync(base, { recursive: true, force: true });
});

const TASKS = '.swarm/projects/p/tasks';
const pinned = (name) => `import assert from 'node:assert/strict';\nimport { add } from '../../../../src/add.mjs';\nassert.equal(add(1, 2), 3, '${name}');\n`;
let count = 0;

/** A checkout with a wrong add(), a committed task "fix", and any extra tasks given as { id: verify }. */
function checkout(extra = {}) {
  const root = path.join(base, `repo-${++count}`);
  const write = (file, text) => {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), text);
  };
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null' } });
  const task = (id, verify) => write(`${TASKS}/${id}.md`, `---\ntitle: ${id}\npaths: ["src/add.mjs"]\nverify: ${JSON.stringify(verify)}\n---\n## Goal\n\nx\n`);
  write('src/add.mjs', 'export const add = (a, b) => a - b;\n');
  write('.gitignore', 'secret.txt\n');
  // The project's own step would fail every proof if it were run.
  write('.swarm/projects/p/project.json', JSON.stringify({ name: 'P', paths: ['src/**'], verify: [{ name: 'whole-suite', run: 'exit 1' }] }));
  task('fix', [`node ${TASKS}/fix.test.mjs`]);
  write(`${TASKS}/fix.test.mjs`, pinned('add is wrong'));
  for (const [id, verify] of Object.entries(extra)) task(id, verify);
  git('init', '-q');
  git('add', '-A');
  git('-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'start');
  /** The patch that `change` makes; the checkout is put back afterwards. */
  const patch = (change) => {
    change();
    const file = path.join(base, `patch-${++count}`);
    fs.writeFileSync(file, git('diff'));
    git('checkout', '-q', '--', '.');
    return file;
  };
  const good = () => write('src/add.mjs', 'export const add = (a, b) => a + b;\n');
  return { root, write, git, task, patch, good };
}

/** Every file with its content, the Git index included. */
function contents(root) {
  const files = fs.readdirSync(root, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.join(e.parentPath ?? e.path, e.name));
  return Object.fromEntries(files.sort().map((file) => [path.relative(root, file), fs.readFileSync(file, 'base64')]));
}

async function proof(repo, options = {}) {
  assert.equal(typeof prove.proveTask, 'function', 'src/prove.mjs does not export proveTask yet');
  const before = contents(repo.root);
  try {
    return await prove.proveTask({ root: repo.root, task: 'p/fix', sandbox: 'none', ...options });
  } finally {
    assert.deepEqual(contents(repo.root), before, 'the checkout was changed');
    assert.deepEqual(fs.readdirSync(scratch), [], 'a temporary copy was left behind');
  }
}

test('a check that fails today is a task, and a fix that makes it pass proves it', async () => {
  const repo = checkout();
  const today = await proof(repo);
  assert.deepEqual([today.task, today.failsToday, today.passesWithPatch, today.proven], ['p/fix', true, null, true]);
  assert.deepEqual(today.problems, []);
  assert.match(today.failureToday, /add is wrong/);
  assert.equal(today.failureWithPatch, '');
  const fixed = await proof(repo, { patchFile: repo.patch(repo.good) });
  assert.deepEqual([fixed.failsToday, fixed.passesWithPatch, fixed.proven], [true, true, true]);
  assert.deepEqual(fixed.problems, []);
});

test('a check that passes today, or a patch that does not fix it, is not proven', async () => {
  const repo = checkout();
  const wrong = await proof(repo, { patchFile: repo.patch(() => repo.write('src/add.mjs', 'export const add = () => 4;\n')) });
  assert.deepEqual([wrong.failsToday, wrong.passesWithPatch, wrong.proven], [true, false, false]);
  assert.match(wrong.failureWithPatch, /add is wrong/);
  repo.good(); // the fix is in the checkout already, not committed
  const done = await proof(repo);
  assert.deepEqual([done.failsToday, done.passesWithPatch, done.proven], [false, null, false]);
  assert.equal(done.failureToday, '');
});

test('the copy is the checkout as it is on disk', async () => {
  const repo = checkout();
  repo.task('draft', [`node ${TASKS}/draft.test.mjs`]);
  repo.write(`${TASKS}/draft.test.mjs`, pinned('from a new file'));
  assert.match((await proof(repo, { task: 'p/draft' })).failureToday, /from a new file/, 'files not committed yet');
  repo.write('secret.txt', 'ignored');
  repo.write('old.txt', 'x');
  repo.git('add', 'old.txt');
  fs.rmSync(path.join(repo.root, 'old.txt'));
  repo.task('seen', ['test ! -e secret.txt && test ! -e old.txt && test -e .gitignore']);
  assert.equal((await proof(repo, { task: 'p/seen' })).failsToday, false, 'ignored and deleted files are not in the copy');
});

test('what a check writes stays in its own copy', async () => {
  const repo = checkout({ writes: ['test ! -e left.txt && echo x > left.txt && echo broken > src/add.mjs && exit 1'] });
  const first = await proof(repo, { task: 'p/writes', patchFile: repo.patch(repo.good) });
  assert.equal(first.failsToday, true);
  assert.match(first.failureWithPatch, /exited 1/);
  assert.deepEqual(first.problems, [], 'the patch applies to a fresh copy');
});

test('a patch no worker could submit does not count', async () => {
  const repo = checkout();
  const cheat = await proof(repo, { patchFile: repo.patch(() => { repo.good(); repo.write(`${TASKS}/fix.test.mjs`, ''); }) });
  assert.deepEqual([cheat.failsToday, cheat.passesWithPatch, cheat.proven], [true, false, false]);
  assert.match(cheat.problems.join('\n'), /fix\.test\.mjs/);
  const patchFile = repo.patch(repo.good);
  repo.write('src/add.mjs', 'export const add = (x, y) => x * y;\n');
  const stale = await proof(repo, { patchFile });
  assert.deepEqual([stale.failsToday, stale.passesWithPatch, stale.proven], [true, false, false]);
  assert.match(stale.problems.join('\n'), /src\/add\.mjs/);
});

test('a check that never ran proves nothing', async () => {
  const repo = checkout({ missing: ['no-such-command-here'], slow: [{ name: 'slow', run: 'exec sleep 20', timeoutSec: 1 }] });
  for (const task of ['p/missing', 'p/slow']) {
    const res = await proof(repo, { task });
    assert.deepEqual([res.failsToday, res.proven], [false, false], task);
    assert.equal(res.problems.length, 1, task);
  }
});

test('mistakes in the request are errors that name what is wrong', async () => {
  const repo = checkout({ unchecked: [] });
  await assert.rejects(proof(repo, { task: 'p/nothing' }), /p\/nothing/);
  await assert.rejects(proof(repo, { task: 'p/unchecked' }), /p\/unchecked/);
  await assert.rejects(proof(repo, { patchFile: path.join(base, 'no-such.patch') }), /no-such\.patch/);
});

test('the text gives each answer in words', () => {
  assert.equal(typeof prove.renderProof, 'function', 'src/prove.mjs does not export renderProof yet');
  const result = { task: 'p/fix', failsToday: true, passesWithPatch: null, proven: true, problems: [], failureToday: 'Verify step "task-1" exited 1.', failureWithPatch: '' };
  const today = prove.renderProof(result);
  assert.match(today, /p\/fix/);
  assert.match(today, /^fails today: yes$/m);
  assert.match(today, /exited 1/);
  assert.doesNotMatch(today, /patch|undefined|null/);
  const both = prove.renderProof({ ...result, passesWithPatch: false, proven: false, problems: ['The patch does not apply: src/add.mjs.'] });
  assert.match(both, /^passes with the patch: no$/m);
  assert.match(both, /src\/add\.mjs/);
  assert.match(prove.renderProof({ ...result, passesWithPatch: true }), /^passes with the patch: yes$/m);
  assert.match(prove.renderProof({ ...result, passesWithPatch: false, proven: false, failureWithPatch: 'Verify step "task-1" exited 7.' }), /exited 7/);
  const passing = prove.renderProof({ ...result, failsToday: false, proven: false, failureToday: '' });
  assert.match(passing, /^fails today: no$/m);
  assert.match(passing, /not a task/);
});
