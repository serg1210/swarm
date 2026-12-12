// A failed run keeps the end of the agent's output on this machine, scrubbed, and never publishes it.
// Git board on a bare repository and the mock runner: no network, no model.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readHistory, lastProblem } from '../src/history.mjs';

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'swarm.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-tail-')));
const remote = path.join(tmp, 'remote.git');
const fakeHome = path.join(tmp, 'vol-home');
const GIT_ENV = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid', GIT_CONFIG_GLOBAL: '/dev/null' };
const nested = Boolean(process.env.SWARM_SANDBOX) || (process.platform !== 'darwin' && process.env.SWARM_TEST_SANDBOX !== 'auto');
const SANDBOX = nested ? ['--unsafe-no-sandbox'] : [];
const swarmHome = path.join(tmp, 'alice');

function sh(cmd, args, cwd) {
  const r = spawnSync(cmd, args, { cwd, env: { ...process.env, ...GIT_ENV }, encoding: 'utf8' });
  assert.equal(r.status, 0, `${cmd} ${args.join(' ')}\n${r.stderr}`);
  return r.stdout;
}

const swarm = (args, env = {}) => {
  const r = spawnSync(process.execPath, [BIN, ...args], { env: { ...process.env, ...GIT_ENV, NO_COLOR: '1', SWARM_HOME: swarmHome, ...env }, encoding: 'utf8' });
  return { code: r.status, out: r.stdout + r.stderr };
};
const write = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
// Every published byte: all objects reachable from any ref of the project's repository.
const published = () => sh('git', ['log', '--all', '-p', '--format=%B'], remote);

test.before(() => {
  const seed = path.join(tmp, 'seed');
  write(path.join(seed, '.swarm/projects/demo/project.json'), JSON.stringify({ name: 'Demo', paths: ['src/**'], protect: ['check.mjs'], verify: [{ name: 'check', run: 'node check.mjs' }], review: { quorum: 1 } }));
  write(path.join(seed, '.swarm/projects/demo/tasks/crash.md'), '---\ntitle: Crash\nsize: S\n---\nCreate src/crash.mjs.\n');
  write(path.join(seed, '.swarm/projects/demo/tasks/retry.md'), '---\ntitle: Retry\nsize: S\n---\nCreate src/wave.mjs.\n');
  write(path.join(seed, 'check.mjs'), "import fs from 'node:fs';\nfor (const f of fs.readdirSync('src')) { const m = await import('./src/' + f); if (typeof Object.values(m)[0] !== 'function') process.exit(1); }\n");
  write(path.join(seed, 'src/index.mjs'), 'export const main = () => 1;\n');
  sh('git', ['init', '-q', '-b', 'main'], seed);
  sh('git', ['add', '-A'], seed);
  sh('git', ['commit', '-q', '-m', 'seed'], seed);
  sh('git', ['init', '-q', '--bare', '-b', 'main', remote], tmp);
  sh('git', ['push', '-q', remote, 'main'], seed);
  assert.equal(swarm(['init', '--handle', 'alice']).code, 0);
});

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('a crashed agent leaves a bounded, scrubbed tail on this machine that status points to', () => {
  // 100 lines with colours, a bell, carriage returns and the volunteer's home directory, then a crash.
  const mock = `for i in $(seq 1 100); do printf '\\033[1mTAILMARK line %s\\033[0m in %s/secret-project\\a\\r\\n' $i "$HOME"; done; echo 'final words' >&2; exit 1`;
  const r = swarm(['run', '--repo', remote, '--runner', 'mock', '--task', 'demo/crash', ...SANDBOX], { SWARM_MOCK_CMD: mock, HOME: fakeHome });
  assert.match(r.out, /Agent stopped/);
  const dir = path.join(swarmHome, 'transcripts');
  const files = fs.readdirSync(dir);
  assert.equal(files.length, 1);
  const file = path.join(dir, files[0]);
  assert.ok(r.out.includes(file), 'the run names the saved file');
  const saved = fs.readFileSync(file, 'utf8');
  const lines = saved.trim().split('\n');
  assert.ok(lines.length <= 40 && Buffer.byteLength(saved) <= 4097);
  assert.match(saved, /TAILMARK line 100 in ~\/secret-project\n/);
  assert.match(saved, /final words/);
  assert.doesNotMatch(saved, /TAILMARK line 1 /);
  assert.ok(!saved.includes(fakeHome) && !saved.includes(tmp));
  assert.doesNotMatch(saved, /[\x00-\x08\x0b-\x1f\x7f]/);

  const problem = lastProblem(readHistory(path.join(swarmHome, 'history.jsonl')));
  assert.equal(problem.transcript, file);
  assert.match(problem.excerpt, /final words$/);
  assert.ok(problem.excerpt.split('\n').length <= 6);
  assert.doesNotMatch(published(), /TAILMARK/);
});

test('a run that fails once and then passes publishes nothing of the failed attempt', () => {
  // Attempt 1 prints the marker and writes a change the check rejects; attempt 2 fixes it.
  const mock = "if [ -f src/wave.mjs ]; then printf 'export const wave = () => 1;\\n' > src/wave.mjs; echo 'Fixed.'; else echo 'TAILMARK2 first try'; echo 'export const x = 1;' > src/wave.mjs; fi";
  const before = fs.readdirSync(path.join(swarmHome, 'transcripts')).length;
  const r = swarm(['run', '--repo', remote, '--runner', 'mock', '--task', 'demo/retry', ...SANDBOX], { SWARM_MOCK_CMD: mock });
  assert.match(r.out, /1 submitted/);
  assert.equal(fs.readdirSync(path.join(swarmHome, 'transcripts')).length, before, 'nothing saved for a run that got through');
  const all = published();
  assert.match(all, /"tree"/, 'a receipt was published');
  assert.doesNotMatch(all, /TAILMARK|transcripts/);
});
