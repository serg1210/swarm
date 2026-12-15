// End to end over the git board with the mock runner: a task held back until the one it builds
// on has merged, a low-risk change merged with no review, and a second reviewer sent in as the
// first one's challenger. No network, no model.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BIN = fileURLToPath(new URL('../bin/swarm.mjs', import.meta.url));
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-flow-')));
const remote = path.join(tmp, 'remote.git');
// While this file exists the project's check fails: a machine where the checks do not reproduce.
const FLAG = path.join(tmp, 'checks-fail-here');
const GIT_ENV = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid', GIT_CONFIG_GLOBAL: '/dev/null' };
// As in e2e.test.mjs: nested OS sandboxes are not possible, and CI machines may have none.
const nested = Boolean(process.env.SWARM_SANDBOX) || (process.platform !== 'darwin' && process.env.SWARM_TEST_SANDBOX !== 'auto');
const SANDBOX = nested ? ['--unsafe-no-sandbox'] : [];

const swarm = (home, args, mock) => {
  const r = spawnSync(process.execPath, [BIN, ...args, '--repo', remote, ...SANDBOX], { env: { ...process.env, ...GIT_ENV, NO_COLOR: '1', SWARM_HOME: path.join(tmp, home), ...(mock && { SWARM_MOCK_CMD: mock }) }, encoding: 'utf8' });
  return { code: r.status, out: r.stdout + r.stderr, stdout: r.stdout };
};
const state = (id) => JSON.parse(swarm('alice', ['tasks', '--json']).stdout).find((t) => t.ref === `p/${id}`).state;
const APPROVE = 'printf "Does what the task asks.\\nVERDICT: APPROVE\\n"';

test.before(() => {
  const seed = path.join(tmp, 'seed');
  const write = (file, text) => (fs.mkdirSync(path.dirname(path.join(seed, file)), { recursive: true }), fs.writeFileSync(path.join(seed, file), text));
  const sh = (...args) => assert.equal(spawnSync('git', args, { cwd: seed, env: { ...process.env, ...GIT_ENV } }).status, 0, args.join(' '));
  write('.swarm/projects/p/project.json', JSON.stringify({ name: 'P', paths: ['src/**', 'docs/**'], verify: [{ name: 'check', run: `test -f keep && test ! -f ${FLAG}` }], review: { quorum: 1, maxRejections: 2, auto: { paths: ['docs/**'] } } }));
  for (const n of ['note', 'guide', 'faq', 'logo', 'tips']) write(`.swarm/projects/p/tasks/${n}.md`, `---\ntitle: Add a ${n}\nsize: S\npaths: ["docs/**"]\n---\nCreate docs/${n}.\n`);
  write('.swarm/projects/p/tasks/parse.md', '---\ntitle: Parse\nsize: S\npaths: ["src/**"]\n---\nCreate src/parse.mjs.\n');
  write('.swarm/projects/p/tasks/render.md', '---\ntitle: Render\nsize: S\nafter: parse\npaths: ["src/**"]\n---\nCreate src/render.mjs from what parse produces.\n');
  write('keep', '');
  fs.mkdirSync(seed, { recursive: true });
  sh('init', '-q', '-b', 'main');
  sh('add', '-A');
  sh('commit', '-q', '-m', 'seed');
  assert.equal(spawnSync('git', ['init', '-q', '--bare', '-b', 'main', remote]).status, 0);
  sh('push', '-q', remote, 'main');
  for (const h of ['alice', 'bob', 'carol']) assert.equal(swarm(h, ['init', '--handle', h]).code, 0);
});

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('a small change to a low-risk path merges with no review, once its checks pass again', () => {
  // A client that skips the claim: sealed now, pushed by hand once the task is done.
  const sealed = /Result is in (\S+)/.exec(swarm('bob', ['run', '--runner', 'mock', '--task', 'p/note', '--dry-run'], 'mkdir -p docs && echo "More." > docs/more.md && echo "Added."').out)?.[1];
  assert.ok(sealed);

  const run = swarm('alice', ['run', '--runner', 'mock', '--task', 'p/note'], 'mkdir -p docs && echo "A note." > docs/note.md && echo "Added the note."');
  assert.match(run.out, /Submitted p\/note/, run.out);
  const merged = swarm('carol', ['merge', 'p/note']);
  assert.match(merged.out, /Re-verifying p\/note/, merged.out);
  assert.match(merged.out, /needs 0/);
  assert.match(merged.out, /Merged p\/note/);
  assert.equal(state('note'), 'done');

  // One unread merge for a task: a second submission for it is read like any other.
  const git = (...args) => spawnSync('git', args, { cwd: sealed, env: { ...process.env, ...GIT_ENV }, encoding: 'utf8' });
  assert.equal(git('push', '--quiet', remote, `HEAD:refs/heads/${git('rev-parse', '--abbrev-ref', 'HEAD').stdout.trim()}`).status, 0);
  assert.match(swarm('carol', ['merge', 'p/note']).out, /Needs 1 independent approval/);
});

const REJECT = 'printf "Wrong.\\nVERDICT: REJECT\\n"';
const docs = (name, make = `echo "Text." > docs/${name}.md`) => swarm('alice', ['run', '--runner', 'mock', '--task', `p/${name}`], `mkdir -p docs && ${make} && echo "Added."`);

test('the maintainer\'s pass spends no review on such a change, and a binary file is never one', () => {
  assert.match(docs('guide').out, /Submitted p\/guide/);
  // The reviewer here would reject anything it was asked about.
  const pass = swarm('carol', ['maintain', '--runner', 'mock'], REJECT);
  assert.doesNotMatch(pass.out, /Reviewing p\/guide/, pass.out);
  assert.match(pass.out, /Merged p\/guide/);
  // The second submission for p/note, left open above, was read in the same pass and closed.
  assert.match(pass.out, /Closed p\/note/);

  // Left unread, but its checks fail on the maintainer's machine: it is reviewed after all and
  // closed, so it does not hold its task.
  assert.match(docs('tips').out, /Submitted p\/tips/);
  fs.writeFileSync(FLAG, '');
  const failing = swarm('carol', ['maintain', '--runner', 'mock'], APPROVE);
  fs.rmSync(FLAG);
  assert.match(failing.out, /Review posted: reject/, failing.out);
  assert.match(failing.out, /Closed p\/tips/);
  assert.equal(state('tips'), 'open');

  assert.match(docs('logo', 'head -c 4000 /dev/urandom > docs/logo.png').out, /Submitted p\/logo/);
  assert.match(swarm('carol', ['merge', 'p/logo']).out, /Needs 1 independent approval/);
});

test('taking the rule back applies to a submission made while it was on', () => {
  assert.match(docs('faq').out, /Submitted p\/faq/);
  const edit = path.join(tmp, 'edit');
  const sh = (cwd, ...args) => assert.equal(spawnSync('git', args, { cwd, env: { ...process.env, ...GIT_ENV } }).status, 0, args.join(' '));
  sh(tmp, 'clone', '-q', remote, edit);
  const manifest = path.join(edit, '.swarm/projects/p/project.json');
  fs.writeFileSync(manifest, JSON.stringify({ ...JSON.parse(fs.readFileSync(manifest, 'utf8')), review: { quorum: 1 } }));
  sh(edit, 'commit', '-qam', 'no more unreviewed merges');
  sh(edit, 'push', '-q', 'origin', 'main');
  assert.match(swarm('carol', ['merge', 'p/faq']).out, /Needs 1 independent approval/);
});

test('a task the maintainers held back after it was submitted gets no unread merge', () => {
  // The rule is on again, but the task is now a draft.
  const edit = path.join(tmp, 'edit');
  const sh = (...args) => assert.equal(spawnSync('git', args, { cwd: edit, env: { ...process.env, ...GIT_ENV } }).status, 0, args.join(' '));
  const manifest = path.join(edit, '.swarm/projects/p/project.json');
  fs.writeFileSync(manifest, JSON.stringify({ ...JSON.parse(fs.readFileSync(manifest, 'utf8')), review: { quorum: 1, auto: { paths: ['docs/**'] } } }));
  const faq = path.join(edit, '.swarm/projects/p/tasks/faq.md');
  fs.writeFileSync(faq, fs.readFileSync(faq, 'utf8').replace('---\ntitle', '---\nstatus: draft\ntitle'));
  sh('commit', '-qam', 'unreviewed merges again, and hold the faq back');
  sh('push', '-q', 'origin', 'main');
  assert.match(swarm('carol', ['merge', 'p/faq']).out, /Needs 1 independent approval/);
});

test('code still needs a review, the second reviewer challenges the first, and the next task waits for the merge', () => {
  assert.equal(state('render'), 'blocked');
  assert.match(swarm('bob', ['run', '--runner', 'mock', '--task', 'p/render'], 'true').out, /is not open/);

  const run = swarm('alice', ['run', '--runner', 'mock', '--task', 'p/parse'], 'mkdir -p src && echo "export const parse = (s) => s;" > src/parse.mjs && echo "Added parse."');
  assert.match(run.out, /Submitted p\/parse/, run.out);
  assert.match(swarm('carol', ['merge', 'p/parse']).out, /Needs 1 independent approval/);

  const first = swarm('bob', ['review', '--runner', 'mock', '--task', 'p/parse'], APPROVE);
  assert.match(first.out, /reading the change/, first.out);
  assert.match(first.out, /Review posted: approve/);
  const second = swarm('carol', ['review', '--runner', 'mock', '--task', 'p/parse'], APPROVE);
  assert.match(second.out, /challenging an approved change/, second.out);
  assert.match(second.out, /Review posted: approve/);

  assert.equal(state('render'), 'blocked', 'submitted is not merged');
  assert.match(swarm('carol', ['merge', 'p/parse']).out, /Merged p\/parse/);
  assert.equal(state('render'), 'open');
});
