import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'bin', 'swarm.mjs');
const GIT_ENV = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid', GIT_CONFIG_GLOBAL: '/dev/null' };
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-last-run-')));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// A local git board: one project, and one task unless `empty`. Nothing leaves the machine.
function board(name, { empty = false } = {}) {
  const seed = path.join(tmp, `${name}-seed`);
  const write = (f, text) => {
    fs.mkdirSync(path.dirname(path.join(seed, f)), { recursive: true });
    fs.writeFileSync(path.join(seed, f), text);
  };
  write('.swarm/projects/demo/project.json', JSON.stringify({ name: 'Demo', paths: ['src/**'], protect: ['check.mjs'], verify: [{ name: 'check', run: 'node check.mjs' }] }));
  if (!empty) write('.swarm/projects/demo/tasks/add-one.md', '---\ntitle: Add a module\nsize: S\n---\nCreate src/one.mjs.\n');
  write('check.mjs', "import fs from 'node:fs';\nif (!fs.existsSync('src/one.mjs')) process.exit(1);\n");
  write('src/index.mjs', 'export const main = () => 1;\n');
  const git = (args, cwd) => assert.equal(spawnSync('git', args, { cwd, env: { ...process.env, ...GIT_ENV }, encoding: 'utf8' }).status, 0, args.join(' '));
  git(['init', '-q', '-b', 'main'], seed);
  git(['add', '-A'], seed);
  git(['commit', '-qm', 'seed'], seed);
  const remote = path.join(tmp, `${name}.git`);
  git(['clone', '-q', '--bare', seed, remote], tmp);
  return remote;
}

// A `claude` that says it is signed out, so a run that names it ends before any agent is asked.
const bin = path.join(tmp, 'bin');
fs.mkdirSync(bin);
fs.writeFileSync(path.join(bin, 'claude'), '#!/bin/sh\nif [ "$1 $2" = "auth status" ]; then echo \'{"loggedIn": false}\'; fi\nexit 1\n', { mode: 0o755 });
// A `claude` that is signed in and out of quota: the run ends at the quota check, as the hourly timer usually does.
const limited = path.join(tmp, 'limited');
fs.mkdirSync(limited);
fs.writeFileSync(path.join(limited, 'claude'), '#!/bin/sh\nif [ "$1 $2" = "auth status" ]; then echo \'{"loggedIn": true}\'; exit 0; fi\necho \'{"type":"rate_limit_event","rate_limit_info":{"status":"rejected"}}\'\n', { mode: 0o755 });

const KEYS = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_REMOTE'];
const env = (home, extra = {}) => ({
  ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !KEYS.includes(k))),
  ...GIT_ENV, NO_COLOR: '1', PATH: `${bin}:${process.env.PATH}`, SWARM_HOME: path.join(tmp, home), SWARM_HANDLE: 't', SWARM_UNSAFE_NO_SANDBOX: '1', ...extra,
});
const markFile = (home) => path.join(tmp, home, 'last-run.json');
const mark = (home) => (fs.statSync(markFile(home), { throwIfNoEntry: false })?.isFile() ? JSON.parse(fs.readFileSync(markFile(home), 'utf8')) : undefined);

// One real `swarm run`. Returns its exit code, its printed result and the mark it left.
// `plain` leaves --json out, as the timer does: then there is no result to read, only the mark.
function run(home, remote, args = [], extra = {}, { plain = false } = {}) {
  const before = Date.now();
  const r = spawnSync(process.execPath, [BIN, 'run', '--repo', remote, ...(plain ? [] : ['--json']), '--unsafe-no-sandbox', ...args], { env: env(home, extra), encoding: 'utf8', timeout: 120000 });
  let out = null;
  try {
    out = JSON.parse(r.stdout);
  } catch {
    // A run that ended with an error printed no result.
  }
  return { code: r.status, out, err: r.stderr, mark: mark(home), before, after: Date.now() };
}

// A mark is exactly { ts, repo, status }, with the time of this run.
function assertMark(res, status, { result = true, repo = true } = {}) {
  if (result) {
    assert.ok(res.out, `the run printed a result: ${res.err}`);
    assert.equal(res.out.status, status, res.err);
  }
  assert.ok(res.mark, `a run that ended with "${status}" left ${path.basename(markFile('x'))} in the Swarm home: ${res.err}`);
  assert.deepEqual(Object.keys(res.mark).sort(), ['repo', 'status', 'ts']);
  assert.equal(res.mark.status, status);
  if (repo) assert.ok(typeof res.mark.repo === 'string' && res.mark.repo.length > 0, 'the mark names the repository');
  else assert.ok(res.mark.repo === null || typeof res.mark.repo === 'string', 'repo is the slug, or null when it was not known yet');
  const at = Date.parse(res.mark.ts);
  assert.ok(at >= res.before - 1000 && at <= res.after + 1000, `the mark carries the time of the run: ${res.mark.ts}`);
  assert.equal(new Date(at).toISOString(), res.mark.ts);
}

test('a run with nothing to do leaves a mark, though it leaves no history line', () => {
  const remote = board('empty', { empty: true });
  const res = run('home-empty', remote, ['--runner', 'mock']);
  assertMark(res, 'empty');
  assert.equal(fs.existsSync(path.join(tmp, 'home-empty', 'history.jsonl')), false);
  // A mark that cannot be written changes nothing about the run.
  fs.mkdirSync(markFile('home-unwritable'), { recursive: true });
  const unwritable = run('home-unwritable', remote, ['--runner', 'mock']);
  assert.deepEqual([unwritable.code, unwritable.out?.status], [0, 'empty'], unwritable.err);
});

test('the timer\'s own command leaves a mark when it stops at the quota check', () => {
  // As `swarm schedule` writes it: no --json, no runner named. The first agent CLI on PATH is out of quota.
  const res = run('home-timer', board('timer'), ['--only-if-expiring', '12', '--max-tasks', '1'], { PATH: `${limited}:/usr/bin:/bin` }, { plain: true });
  assert.equal(res.code, 0, res.err);
  assertMark(res, 'quota', { result: false });
  assert.equal(fs.existsSync(path.join(tmp, 'home-timer', 'history.jsonl')), false);
});

test('each run replaces the mark of the one before, whatever it did', () => {
  const remote = board('work');
  // The agent could not start: the run ends before a task is claimed.
  const blocked = run('home-work', remote, ['--runner', 'claude']);
  assertMark(blocked, 'setup');
  // An agent that changes nothing: the task does not pass verification.
  const failed = run('home-work', remote, ['--runner', 'mock'], { SWARM_MOCK_CMD: 'true' });
  assertMark(failed, 'failed');
  assert.equal(failed.mark.repo, blocked.mark.repo);
  assert.ok(Date.parse(failed.mark.ts) >= Date.parse(blocked.mark.ts));
  // The mark's repository is the one a history line of the same run names.
  const lines = fs.readFileSync(path.join(tmp, 'home-work', 'history.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(failed.mark.repo, lines.at(-1).repo);
  // A dry run is not a run of the schedule: it leaves the mark as it is.
  const kept = fs.readFileSync(markFile('home-work'), 'utf8');
  const dry = run('home-work', remote, ['--runner', 'mock', '--dry-run'], { SWARM_MOCK_CMD: 'true' });
  assert.ok(dry.out, dry.err);
  assert.equal(fs.readFileSync(markFile('home-work'), 'utf8'), kept);
  const none = run('home-dry', remote, ['--runner', 'mock', '--dry-run'], { SWARM_MOCK_CMD: 'true' });
  assert.ok(none.out, none.err);
  assert.equal(none.mark, undefined);
});

test('a run that stops on an error leaves a mark that says so, and fails as before', () => {
  // The repository cannot be read: the run has no result. A timer that fails every hour must not look like one that stopped.
  // It fails as it does today: exit code 1 and the line that names the command that failed.
  const failsAsToday = (r) => {
    assert.equal(r.code, 1, r.err);
    assert.match(r.err, /^✗ git clone .* failed/m);
  };
  const res = run('home-error', path.join(tmp, 'missing.git'), ['--runner', 'mock']);
  failsAsToday(res);
  assert.equal(res.out, null);
  // The exact key set and the status leave the error's text no place in the mark.
  assertMark(res, 'error', { result: false, repo: false });
  // Without --json it fails the same way and leaves the same mark.
  const plain = run('home-error-plain', path.join(tmp, 'missing.git'), ['--runner', 'mock'], {}, { plain: true });
  failsAsToday(plain);
  assertMark(plain, 'error', { result: false, repo: false });
  // A mark that cannot be written changes nothing about the failure.
  fs.mkdirSync(markFile('home-error-unwritable'), { recursive: true });
  failsAsToday(run('home-error-unwritable', path.join(tmp, 'missing.git'), ['--runner', 'mock']));
  // A dry run leaves no mark, whatever happens to it.
  const dry = run('home-error-dry', path.join(tmp, 'missing.git'), ['--runner', 'mock', '--dry-run']);
  failsAsToday(dry);
  assert.equal(dry.mark, undefined);
});

// One request to the real connector over stdio; it answers and exits when its input ends.
function status(home) {
  const r = spawnSync(process.execPath, [BIN, 'mcp'], {
    input: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'swarm_status', arguments: {} } }) + '\n',
    env: { PATH: '/usr/bin:/bin', HOME: tmp, SWARM_HOME: path.join(tmp, home), SWARM_REPO: path.join(tmp, 'missing.git'), SWARM_UNSAFE_NO_SANDBOX: '1' },
    encoding: 'utf8',
  });
  assert.ok(r.stdout.trim(), `the connector answered nothing: ${r.stderr}`);
  const { result } = JSON.parse(r.stdout.trim().split('\n').at(-1));
  assert.notEqual(result.isError, true, result.content[0].text);
  return JSON.parse(result.content[0].text);
}

function doctorLine(home) {
  const r = spawnSync(process.execPath, [BIN, 'doctor', '--json', '--repo', path.join(tmp, 'missing.git')], {
    env: { PATH: '/usr/bin:/bin', HOME: tmp, SWARM_HOME: path.join(tmp, home), SWARM_UNSAFE_NO_SANDBOX: '1' },
    encoding: 'utf8',
  });
  assert.ok(r.stdout.trim(), `doctor printed nothing: ${r.stderr}`);
  const lines = JSON.parse(r.stdout).checks.filter((c) => c.label === 'last run');
  assert.equal(lines.length, 1, 'doctor has one line labelled "last run"');
  return lines[0];
}

const put = (home, text) => {
  fs.mkdirSync(path.join(tmp, home), { recursive: true });
  fs.writeFileSync(markFile(home), text);
};

test('the description of swarm_status names lastRun', () => {
  const r = spawnSync(process.execPath, [BIN, 'mcp'], {
    input: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }) + '\n',
    env: { PATH: '/usr/bin:/bin', HOME: tmp, SWARM_HOME: path.join(tmp, 'status-list'), SWARM_REPO: path.join(tmp, 'missing.git'), SWARM_UNSAFE_NO_SANDBOX: '1' },
    encoding: 'utf8',
  });
  assert.ok(r.stdout.trim(), `the connector answered nothing: ${r.stderr}`);
  const tool = JSON.parse(r.stdout.trim().split('\n').at(-1)).result.tools.find((t) => t.name === 'swarm_status');
  assert.match(tool.description, /lastRunProblem/);
  assert.match(tool.description, /\blastRun\b(?!Problem)/);
});

test('swarm_status carries the mark, or null when there is none to read', () => {
  const fresh = status('status-fresh');
  assert.ok(Object.hasOwn(fresh, 'lastRun'), 'lastRun is present even when it is null');
  assert.equal(fresh.lastRun, null);
  const m = { ts: '2026-12-16T08:00:00.000Z', repo: 'acme--tools', status: 'quota' };
  put('status-quota', JSON.stringify(m));
  assert.deepEqual(status('status-quota').lastRun, m);
  // Not a mark: unreadable, no time, a time that is not one, a status that is not text.
  for (const [i, text] of ['not json', '{"status":"quota"}', '{"ts":"soon","status":"quota"}', '{"ts":"2026-12-16T08:00:00.000Z","status":3}', '[]', 'null'].entries()) {
    put(`status-bad-${i}`, text);
    assert.equal(status(`status-bad-${i}`).lastRun, null, text);
  }
});

test('swarm doctor says when the last run was and how it ended, and never fails over it', () => {
  assert.deepEqual(doctorLine('doctor-fresh'), { ok: true, label: 'last run', detail: 'none on record' });
  put('doctor-quota', JSON.stringify({ ts: '2026-12-16T08:00:00.000Z', repo: 'acme--tools', status: 'quota' }));
  assert.deepEqual(doctorLine('doctor-quota'), { ok: true, label: 'last run', detail: '2026-12-16T08:00:00.000Z (quota)' });
  put('doctor-bad', 'not json');
  assert.deepEqual(doctorLine('doctor-bad'), { ok: true, label: 'last run', detail: 'none on record' });
});
