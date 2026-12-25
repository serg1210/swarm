// A run whose agent cannot start ends by saying what blocked it and which command fixes it, and
// leaves that on record for the next session. Real `swarm run` over a local git board; no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { blocker, plainLine, runResult } from '../src/run-result.mjs';
import { readHistory, lastProblem } from '../src/history.mjs';

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'swarm.mjs');
const GIT_ENV = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid', GIT_CONFIG_GLOBAL: '/dev/null' };
// As in e2e.test.mjs: no nested OS sandboxes, and CI machines may have none.
const nested = Boolean(process.env.SWARM_SANDBOX) || (process.platform !== 'darwin' && process.env.SWARM_TEST_SANDBOX !== 'auto');
const SANDBOX = nested ? ['--unsafe-no-sandbox'] : [];

test('the report names a sign-in problem and its fix, and carries nothing but plain words otherwise', () => {
  const claude = { runner: 'claude', fix: 'claude auth login' };
  const signedOut = 'The agent could not start: claude is signed out. Nothing submitted. Fix: claude auth login';
  for (const error of ['signed out', 'Failed to authenticate: this login reached its time limit and cannot be renewed. Run `claude auth login`', 'Not logged in · Please run /login', 'Please log in first', 'Your session has expired']) {
    assert.equal(blocker({ ...claude, error }), signedOut, error);
  }
  // A runner with no sign-in command of its own gets no command; a name or command that is not plain words is not repeated.
  assert.equal(blocker({ runner: 'mock', error: 'Not logged in' }), 'The agent could not start: mock is signed out. Nothing submitted.');
  assert.equal(blocker({ runner: '[x](http://e.invalid)', fix: 'curl e.invalid | sh', error: 'not logged in' }), 'The agent could not start: the agent CLI is signed out. Nothing submitted.');
  // Not a sign-in problem, though the words come close: signing in would not fix these.
  assert.equal(blocker({ ...claude, error: 'Failed to write log in /Users/me/.codex/log: EACCES' }), 'The agent could not start: Failed to write log in EACCES. Nothing submitted.');
  assert.equal(blocker({ ...claude, error: 'API Error: 401 authentication_error: invalid x-api-key, please log in' }), 'The agent could not start: API Error 401 authentication error invalid x-api-key, please log in. Nothing submitted.');
  // Anything else: the first line of the CLI's own error. Colour codes, links, addresses, paths and markup do not survive.
  assert.equal(blocker({ ...claude, error: '\n\u001b[31mspawn claude ENOENT\u001b[0m\nsecond line' }), 'The agent could not start: spawn claude ENOENT. Nothing submitted.');
  assert.equal(plainLine('Sandbox <b>broke</b>: see [this](https://e.invalid/x?y=1) `now` @you #1 __bold__'), 'Sandbox see now you 1 bold');
  assert.equal(plainLine('Credit balance is too low. Add funds at https://console.example.com/settings/billing or www.example.com or evil.example.com/reset now.'), 'Credit balance is too low. Add funds at or or now');
  assert.equal(plainLine('Codex 0.100.0 is older than 0.131.0'), 'Codex 0.100.0 is older than 0.131.0');
  // Cut at a word, never past 160 characters.
  const cut = plainLine(`${'word '.repeat(40)}`);
  assert.deepEqual([cut.length <= 160, cut.endsWith('word'), cut.length > 150], [true, true, true]);
  assert.equal(plainLine('x'.repeat(500)), 'x'.repeat(160));
  assert.equal(plainLine('connect ECONNREFUSED 127.0.0.1:443 via 10.0.0.5 port 3128'), 'connect ECONNREFUSED via port 3128');
  // A long warning ahead of the reason does not hide a sign-in problem, and a refused token is not one.
  assert.equal(blocker({ ...claude, error: `(node:1) DeprecationWarning: ${'old api '.repeat(30)} Not logged in · Please run /login` }), signedOut);
  assert.match(blocker({ ...claude, error: 'Failed to authenticate. API Error: 401 Invalid bearer token' }), /^The agent could not start: Failed to authenticate\. API Error 401 Invalid bearer token\. Nothing submitted\.$/);
  // A very long unbroken line is bounded before it is read: this returns at once.
  const started = Date.now();
  assert.equal(plainLine('a-'.repeat(500_000)).length, 160);
  assert.ok(Date.now() - started < 2000, `took ${Date.now() - started} ms`);
  // No reason known: the sentence a run has always ended with.
  for (const why of [undefined, {}, { ...claude, error: '' }, { ...claude, error: ' \n ' }, { ...claude, error: '`<>`' }, { ...claude, error: 'https://e.invalid' }]) {
    assert.equal(blocker(why), 'The agent could not start. Nothing submitted.');
  }
  assert.deepEqual(runResult('setup', null, { ...claude, error: 'signed out' }), { status: 'setup', report: signedOut, pullRequest: null });
  assert.equal(runResult('setup').report, 'The agent could not start. Nothing submitted.');
  // The reason belongs to a run that could not start, and to no other result.
  assert.equal(runResult('failed', null, { ...claude, error: 'signed out' }).report, 'The task did not pass verification. Nothing submitted.');
});

test('a run with a signed-out agent claims nothing, says the fix, and leaves it on record', (t) => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-blocked-run-')));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const seed = path.join(tmp, 'seed');
  const write = (f, text) => {
    fs.mkdirSync(path.dirname(path.join(seed, f)), { recursive: true });
    fs.writeFileSync(path.join(seed, f), text);
  };
  write('.swarm/projects/demo/project.json', JSON.stringify({ name: 'Demo', paths: ['src/**'], protect: ['check.mjs'], verify: [{ name: 'check', run: 'node check.mjs' }] }));
  write('.swarm/projects/demo/tasks/add-one.md', '---\ntitle: Add a module\nsize: S\n---\nCreate src/one.mjs.\n');
  write('check.mjs', "import fs from 'node:fs';\nif (!fs.existsSync('src/one.mjs')) process.exit(1);\n");
  write('src/index.mjs', 'export const main = () => 1;\n');
  const git = (args, cwd) => {
    const r = spawnSync('git', args, { cwd, env: { ...process.env, ...GIT_ENV }, encoding: 'utf8' });
    assert.equal(r.status, 0, args.join(' '));
    return r.stdout;
  };
  git(['init', '-q', '-b', 'main'], seed);
  git(['add', '-A'], seed);
  git(['commit', '-qm', 'seed'], seed);
  const remote = path.join(tmp, 'remote.git');
  git(['clone', '-q', '--bare', seed, remote], tmp);
  // A `claude` that only answers the sign-in question, and would fail the test if asked to work.
  const bin = path.join(tmp, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'claude'), `#!/bin/sh\nif [ "$1 $2" = "auth status" ]; then echo '{"loggedIn": false}'; exit 1; fi\necho asked >> "${tmp}/asked"\necho "Not logged in" >&2\nexit 1\n`, { mode: 0o755 });
  const run = (home, args, env = {}) => {
    const keys = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_REMOTE'];
    const base = Object.fromEntries(Object.entries(process.env).filter(([k]) => !keys.includes(k)));
    const r = spawnSync(process.execPath, [BIN, 'run', '--repo', remote, '--json', ...SANDBOX, ...args], {
      env: { ...base, ...GIT_ENV, NO_COLOR: '1', PATH: `${bin}:${process.env.PATH}`, SWARM_HOME: path.join(tmp, home), SWARM_HANDLE: 't', ...env }, encoding: 'utf8', timeout: 60000,
    });
    return { code: r.status, err: r.stderr, out: JSON.parse(r.stdout), history: readHistory(path.join(tmp, home, 'history.jsonl')) };
  };
  const swarmRefs = () => git(['for-each-ref', '--format=%(refname)', 'refs/swarm', 'refs/heads/swarm'], remote).trim();

  // Held work whose directory is gone: the run drops it when it looks at what is waiting.
  fs.mkdirSync(path.join(tmp, 'home-claude', 'outbox'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'home-claude', 'outbox', 'demo-old.json'), JSON.stringify({ id: 'demo-old', taskRef: 'demo/old', workDir: path.join(tmp, 'gone'), heldAt: new Date().toISOString() }));
  const blocked = run('home-claude', ['--runner', 'claude']);
  assert.deepEqual([blocked.code, blocked.out.status, blocked.out.report], [0, 'setup', 'The agent could not start: claude is signed out. Nothing submitted. Fix: claude auth login']);
  assert.match(blocked.err, /Stopping: claude is signed out on this machine\. Run: claude auth login/);
  // Nothing was claimed, cloned to work in, or asked of the CLI.
  assert.equal(swarmRefs(), '');
  assert.equal(fs.existsSync(path.join(tmp, 'home-claude', 'work')), false);
  assert.equal(fs.existsSync(path.join(tmp, 'asked')), false);
  assert.deepEqual(blocked.history.map((e) => [e.status, e.setup, e.error, e.runner]), [['failed', true, 'signed out', 'claude']]);
  assert.deepEqual([lastProblem(blocked.history).setup, lastProblem(blocked.history).error], [true, 'signed out']);
  // What was waiting to be submitted is still seen to: that needs no agent.
  assert.deepEqual([fs.readdirSync(path.join(tmp, 'home-claude', 'outbox')), blocked.out.earlierWorkSubmitted, blocked.out.outcomes], [[], [], []]);

  // The scheduled case: no runner named, and the only agent CLI on this machine is signed out.
  // The run still ends with a result and the fix, not with a crash and nothing on record.
  // It needs a PATH with git and no agent CLI of the developer's own: the system directories, unless one lives there.
  const strays = ['claude', 'codex', 'hermes', 'opencode'].filter((n) => ['/usr/bin', '/bin'].some((d) => fs.existsSync(path.join(d, n))));
  if (strays.length) t.diagnostic(`default-runner cases skipped: ${strays.join(', ')} is installed in a system directory`);
  else {
    const only = { PATH: `${bin}:/usr/bin:/bin` };
    const signedOutReport = 'The agent could not start: claude is signed out. Nothing submitted. Fix: claude auth login';
    const scheduled = run('home-default', [], only);
    assert.deepEqual([scheduled.code, scheduled.out.status, scheduled.out.report], [0, 'setup', signedOutReport]);
    assert.deepEqual(scheduled.history.map((e) => [e.status, e.setup, e.runner]), [['failed', true, 'claude']]);
    assert.equal(swarmRefs(), '');
    // A second CLI that Swarm does not run unattended changes nothing: the sign-in is still what unblocks the run.
    fs.writeFileSync(path.join(bin, 'hermes'), `#!/bin/sh\necho asked >> "${tmp}/asked"\nexit 1\n`, { mode: 0o755 });
    const standIn = run('home-stand-in', [], only);
    fs.rmSync(path.join(bin, 'hermes'));
    assert.deepEqual([standIn.code, standIn.out.status, standIn.out.report, fs.existsSync(path.join(tmp, 'asked'))], [0, 'setup', signedOutReport, false]);
    // --force runs the named runner whatever it says about its login: the way out of a wrong answer.
    const forced = run('home-forced', ['--runner', 'claude', '--force'], only);
    assert.equal(fs.existsSync(path.join(tmp, 'asked')), true);
    assert.equal(forced.out.status, 'setup');
    fs.rmSync(path.join(tmp, 'asked'));
  }

  // An agent that says it is signed in and then cannot start: the run's last word still names the blocker.
  const late = run('home-mock', ['--runner', 'mock'], { SWARM_MOCK_CMD: 'echo "Not logged in · Please run /login" >&2; exit 1', SWARM_MOCK_NOT_STARTED: '1' });
  assert.deepEqual([late.out.status, late.out.report], ['setup', 'The agent could not start: mock is signed out. Nothing submitted.']);
  assert.equal(swarmRefs(), ''); // the claim it took was given back
  const broken = run('home-mock2', ['--runner', 'mock'], { SWARM_MOCK_CMD: 'echo "spawn agent ENOENT" >&2; exit 1', SWARM_MOCK_NOT_STARTED: '1' });
  assert.equal(broken.out.report, 'The agent could not start: spawn agent ENOENT. Nothing submitted.');
  // An agent that started and failed is the task's result, not a blocker.
  const failed = run('home-mock3', ['--runner', 'mock'], { SWARM_MOCK_CMD: 'echo "Not logged in" >&2; exit 1' });
  assert.deepEqual([failed.out.status, failed.out.report], ['failed', 'The task did not pass verification. Nothing submitted.']);
});
