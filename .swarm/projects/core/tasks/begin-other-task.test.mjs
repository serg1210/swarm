import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'begin-other-')));
const home = path.join(tmp, 'home');
process.env.SWARM_HOME = home; // read when util.mjs loads
process.env.SWARM_UNSAFE_NO_SANDBOX = '1'; // no check runs here, so no sandbox is needed
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { beginSession } = await import('../../../../src/session.mjs');
const { createIdentity } = await import('../../../../src/identity.mjs');

const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid', GIT_CONFIG_GLOBAL: '/dev/null' };
const git = (args, cwd = tmp) => {
  const r = spawnSync('git', args, { cwd, env, encoding: 'utf8' });
  assert.equal(r.status, 0, `${args.join(' ')}\n${r.stderr}`);
  return r.stdout;
};
const seed = path.join(tmp, 'seed'), remote = path.join(tmp, 'remote.git');
fs.mkdirSync(path.join(seed, '.swarm/projects/demo/tasks'), { recursive: true });
fs.writeFileSync(path.join(seed, '.swarm/projects/demo/project.json'), JSON.stringify({ name: 'Demo', verify: [{ name: 't', run: 'true' }] }));
for (const id of ['one', 'two']) fs.writeFileSync(path.join(seed, `.swarm/projects/demo/tasks/${id}.md`), `---\ntitle: Change ${id}\npaths: ["src/${id}.mjs"]\n---\nBody of ${id}\n`);
git(['init', '-q', '-b', 'main'], seed);
git(['add', '-A'], seed);
git(['commit', '-qm', 'seed'], seed);
git(['clone', '-q', '--bare', seed, remote]);

const identity = createIdentity({ handle: 'tester' });
const claims = () => git(['ls-remote', remote, 'refs/swarm/claims/*']);
const begin = (taskRef, mode = 'shell') => beginSession({ identity, targets: [{ repo: remote }], taskRef, agent: 'claude', mode });
const sessionFile = () => path.join(home, 'sessions', fs.readdirSync(path.join(home, 'sessions')).at(-1));

test('asking for another task names the unfinished session instead of handing out its task', async () => {
  const first = await begin('demo/one');
  assert.equal(first.task, 'demo/one');
  const before = { claims: claims(), session: fs.readFileSync(sessionFile(), 'utf8') };

  for (const asked of ['demo/two', 'two']) {
    const res = await begin(asked);
    assert.equal(res.session, null);
    assert.deepEqual(res.unfinished, { session: first.session, task: 'demo/one', expiresAt: first.expiresAt });
    for (const key of ['resumed', 'task', 'workDir', 'instructions']) assert.ok(!(key in res), `${key} belongs to the other task`);
    assert.doesNotMatch(JSON.stringify(res), /Body of one/);
    for (const part of ['demo/one', asked]) assert.ok(res.message.includes(part), res.message);
    assert.match(res.message, new RegExp(`task finish --session ${first.session}`));
    assert.match(res.message, new RegExp(`task abandon --session ${first.session}`));
    assert.match(res.message, /nothing (?:was|has been) claimed/i);
  }
  assert.equal(claims(), before.claims, 'no claim is made or given back');
  assert.equal(fs.readFileSync(sessionFile(), 'utf8'), before.session, 'the open session is untouched');
  assert.ok(fs.existsSync(first.workDir));

  // The same task, by its full or short name, and no task at all still resume it.
  for (const same of ['demo/one', 'one', undefined]) {
    const res = await begin(same);
    assert.equal(res.resumed, true, String(same));
    assert.equal(res.session, first.session);
    assert.equal(res.workDir, first.workDir);
    assert.match(res.instructions, /Body of one/);
  }
});

test('a connector session is ended with the connector tools', async () => {
  const file = sessionFile();
  const session = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, JSON.stringify({ ...session, mode: 'connector' }));
  const res = await begin('demo/two', 'connector');
  assert.equal(res.session, null);
  assert.ok(res.message.includes(session.id));
  assert.match(res.message, /swarm_finish/);
  assert.match(res.message, /swarm_abandon/);
  fs.writeFileSync(file, JSON.stringify(session));
});

test('a session whose claim ran out does not stand in the way', async () => {
  const file = sessionFile();
  const session = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, JSON.stringify({ ...session, expiresAt: new Date(Date.now() - 1000).toISOString() }));
  const res = await begin('demo/two');
  assert.equal(res.task, 'demo/two');
  assert.ok(res.session && !res.resumed && !res.unfinished);
});
