// `swarm task begin` for another task while a session is open: says so, and leaves everything alone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'swarm.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-begin-other-')));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const home = path.join(tmp, 'home');
const remote = path.join(tmp, 'remote.git');
const env = { ...process.env, SWARM_HOME: home, SWARM_LANE: '', SWARM_UNSAFE_NO_SANDBOX: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid', GIT_CONFIG_GLOBAL: '/dev/null' };
const sh = (cmd, args, cwd = tmp) => {
  const r = spawnSync(cmd, args, { cwd, env, encoding: 'utf8' });
  assert.equal(r.status, 0, `${cmd} ${args.join(' ')}\n${r.stderr}`);
  return r.stdout;
};
const begin = (...args) => JSON.parse(sh(process.execPath, [BIN, 'task', 'begin', '--repo', remote, ...args]));

test('task begin for another task reports the open session without reaching the project', () => {
  const seed = path.join(tmp, 'seed');
  for (const project of ['demo', 'other']) {
    fs.mkdirSync(path.join(seed, `.swarm/projects/${project}/tasks`), { recursive: true });
    fs.writeFileSync(path.join(seed, `.swarm/projects/${project}/project.json`), JSON.stringify({ name: project, verify: [{ name: 't', run: 'true' }] }));
    fs.writeFileSync(path.join(seed, `.swarm/projects/${project}/tasks/one.md`), `---\ntitle: One of ${project}\npaths: ["src/**"]\n---\nBody\n`);
  }
  sh('git', ['init', '-q', '-b', 'main'], seed);
  sh('git', ['add', '-A'], seed);
  sh('git', ['commit', '-qm', 'seed'], seed);
  sh('git', ['clone', '-q', '--bare', seed, remote]);

  const first = begin('--task', 'demo/one');
  assert.equal(first.task, 'demo/one');
  const file = path.join(home, 'sessions', `${first.session}.json`);
  const saved = fs.readFileSync(file, 'utf8');

  // With the project out of reach, any claim, board read or progress signal would fail the command.
  fs.renameSync(remote, `${remote}.away`);
  const res = begin('--task', 'other/one'); // same short name, another project: still another task
  fs.renameSync(`${remote}.away`, remote);

  assert.deepEqual(Object.keys(res).sort(), ['message', 'session', 'unfinished']);
  assert.equal(res.session, null);
  assert.deepEqual(res.unfinished, { session: first.session, task: 'demo/one', expiresAt: first.expiresAt });
  // The skill relays only the first sentence, so that one must say what is in the way.
  const [sentence] = res.message.split('. ');
  for (const part of ['other/one', 'demo/one', first.session, 'nothing was claimed']) assert.ok(sentence.includes(part), res.message);
  assert.equal(fs.readFileSync(file, 'utf8'), saved);

  assert.equal(begin('--task', 'one').session, first.session, 'its own short name still resumes it');

  // The way out that the message names works, and the other task can then start.
  assert.ok(res.message.includes(`task abandon --session ${first.session}`), res.message);
  spawnSync(process.execPath, [BIN, 'task', 'abandon', '--session', first.session], { cwd: tmp, env });
  assert.equal(begin('--task', 'other/one').task, 'other/one');
});
