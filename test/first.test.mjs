import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { firstPreview, renderFirst, validateFirst } from '../src/first.mjs';

const bin = fileURLToPath(new URL('../bin/swarm.mjs', import.meta.url));
const row = (ref, size, state = 'open') => ({
  repo: 'o/demo', github: 'o/demo', state, base: 'a'.repeat(40),
  project: { verify: [{ name: 'unit' }] },
  task: { ref, size, title: 'Make a change', paths: ['src/**'], verify: [{ name: 'feature' }] },
});

test('recommend small verified work, keep other states out, never substitute a command for an empty queue', () => {
  const list = [row('p/l', 'L'), row('p/m', 'M'), row('p/b', 'S'), row('p/a', 'S', 'claimed')];
  const tied = [...list, row('p/c', 'S')];
  assert.equal(firstPreview(tied, () => 0).task, 'p/b');
  assert.equal(firstPreview(tied, () => 0.99).task, 'p/c');
  const p = firstPreview(list);
  assert.equal(p.task, 'p/b');
  assert.deepEqual(p.checks, ['unit', 'feature']);
  assert.match(p.publication, /fork/);
  assert.ok(renderFirst(p).includes(p.start));
  assert.equal(firstPreview([list.at(-1)]).task, null);
  assert.equal(firstPreview([]).start, undefined);
  for (const state of ['stuck', 'draft', 'unpublished', 'done']) assert.equal(firstPreview([row('p/x', 'S', state)]).task, null);
  assert.throws(() => firstPreview([row('p/a; echo x', 'S')]), /Invalid/);
  for (const extra of [{ start: '' }, { start: p.base }, { force: true }, { task: 'b' }]) {
    assert.throws(() => validateFirst({ _: [], ...extra }), /swarm first/);
  }
});

for (const plan of ['dual', 'weekly']) test('local board with stub Codex and Docker, ' + plan + ' quota', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'first-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const repo = path.join(root, "repo with 'quote");
  const home = path.join(root, 'home');
  // A small $TMPDIR of its own: the Codex profile closes the temp folder and every file beside the work directory.
  const env = { ...process.env, SWARM_HOME: home, SWARM_HANDLE: 'tester', CODEX_HOME: root, TMPDIR: fs.mkdirSync(path.join(root, 'tmp'), { recursive: true }),
    PATH: root + ':' + process.env.PATH, GIT_CONFIG_GLOBAL: '/dev/null', SWARM_NO_AUTO_UPDATE: '1',
    GIT_AUTHOR_NAME: 'tester', GIT_AUTHOR_EMAIL: 'test@example.org', GIT_COMMITTER_NAME: 'tester', GIT_COMMITTER_EMAIL: 'test@example.org' };
  delete env.SWARM_REPO;
  delete env.SWARM_IDENTITY;
  const write = (p, text) => {
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, text, { mode: 0o755 });
  };
  const git = (...args) => {
    const r = spawnSync('git', args, { cwd: repo, env, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  const first = (...args) => spawnSync(process.execPath, [bin, 'first', '--repo', repo, ...args], { env, encoding: 'utf8' });
  const dir = path.join(repo, '.swarm/projects/demo');
  write(path.join(dir, 'project.json'), JSON.stringify({ name: 'Demo', paths: ['change.txt'], verify: [{ name: 'check', run: 'test -f change.txt' }], sandbox: { image: 'fixture' } }));
  for (const id of ['a', 'b']) write(path.join(dir, 'tasks', id + '.md'), '---\ntitle: Small task\nsize: S\n---\nAdd change.txt');
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-qm', 'seed');
  const base = git('rev-parse', 'HEAD');
  const pilot = spawnSync(process.execPath, [bin, 'pilot', '--repo', repo, '--project', 'demo', '--json'], { env, encoding: 'utf8' });
  assert.equal(pilot.status, 0, pilot.stderr);
  const previewPlan = JSON.parse(pilot.stdout);
  assert.deepEqual(previewPlan.tasks.map(t => t.task), ['demo/a', 'demo/b']);
  assert.equal(previewPlan.shortage, 3);
  assert.ok(previewPlan.tasks.every(t => !t.preview.includes('--start')));
  write(path.join(root, 'codex'), '#!/bin/sh\necho called > "$CODEX_HOME/runner-called"\nexit 1\n');
  const result = first('--json', '--task', 'demo/b');
  assert.equal(fs.existsSync(path.join(root, 'runner-called')), false);
  assert.equal(result.status, 0, result.stderr);
  const preview = JSON.parse(result.stdout);
  assert.equal(preview.task, 'demo/b');
  assert.equal(preview.base, base);
  assert.deepEqual(preview.paths, ['change.txt']);
  assert.equal(fs.existsSync(path.join(home, 'identity.json')), false);
  assert.equal(git('for-each-ref', 'refs/swarm'), '');
  assert.equal(JSON.parse(first('--task', 'demo/missing', '--json').stdout).task, null);
  const args = ['--task', 'demo/b', '--start', base, '--runner', 'codex'];
  assert.match(first('--task', 'demo/b', '--start', '0'.repeat(40)).stderr, /repository changed/);
  assert.notEqual(first(...args, '--force').status, 0);
  write(path.join(home, 'config.json'), '{"sandbox":"docker"}');
  write(path.join(root, 'codex'), `#!/bin/sh
if [ "$*" = "login status" ]; then exit "\${STUB_LOGIN_STATUS:-0}"; fi
if [ "$1" = --version ]; then echo "codex-cli \${STUB_VERSION:-0.131.0}"; exit 0; fi
if [ "$1" = app-server ]; then
  read -r one; echo '{"id":1,"result":{}}'
  read -r two; read -r three; echo '{"id":2,"error":{"code":-32601}}'
  exit 0
fi
if [ "$1" = sandbox ]; then exit 0; fi
if [ "$1" != exec ]; then exit 2; fi
echo started >> "$CODEX_HOME/starts"
cat >/dev/null
echo ok > change.txt
echo '{"type":"turn.completed","usage":{"input_tokens":1}}'
`);
  write(path.join(root, 'docker'), `#!/bin/sh
while [ "$#" -gt 0 ]; do
  if [ "$1" = -v ]; then test -f "\${2%:/work}/change.txt"; exit $?; fi
  shift
done
exit 1
`);
  const quota = used => {
    const win = minutes => ({ used_percent: used, window_minutes: minutes, resets_at: Math.floor(Date.now() / 1000) + 600 });
    write(path.join(root, 'sessions/rollout-example.jsonl'), JSON.stringify({ timestamp: new Date().toISOString(), type: 'token_count',
      rate_limits: plan === 'weekly'
        ? { limit_id: 'codex', plan_type: 'pro', primary: win(10080), secondary: null }
        : { primary: win(300), secondary: win(10080) } }));
  };
  env.STUB_VERSION = '0.130.9';
  assert.match(first(...args).stderr, /Update Codex to 0\.131\.0 or later \(this is 0\.130\.9\)/);
  delete env.STUB_VERSION;
  env.STUB_LOGIN_STATUS = '1';
  assert.match(first(...args).stderr, /codex login/);
  delete env.STUB_LOGIN_STATUS;
  assert.match(first(...args).stderr, /both current quota windows/);
  quota(92);
  assert.match(first(...args).stderr, /reserve/);
  assert.equal(git('for-each-ref', 'refs/swarm'), '');
  assert.equal(fs.existsSync(path.join(home, 'identity.json')), false);
  assert.equal(fs.existsSync(path.join(root, 'starts')), false);
  quota(5);
  const started = first(...args);
  assert.equal(started.status, 0, started.stderr + started.stdout);
  assert.match(started.stdout, /Submitted demo\/b/);
  assert.match(git('for-each-ref', '--format=%(refname)', 'refs/heads/swarm'), /^refs\/heads\/swarm\/demo\/b\/[a-f0-9]+$/);
  const branch = git('for-each-ref', '--format=%(refname)', 'refs/heads/swarm').trim();
  const receiptPath = git('show', '--name-only', '--format=', branch).split('\n').find((f) => f.startsWith('.swarm/receipts/'));
  assert.equal(JSON.parse(git('show', `${branch}:${receiptPath}`)).agent.version, '0.131.0'); // the receipt names the Codex that ran
  assert.match(first(...args).stderr, /Task unavailable/);
  assert.equal(fs.readFileSync(path.join(root, 'starts'), 'utf8'), 'started\n');
  assert.equal(JSON.parse(first('--json').stdout).task, 'demo/a');
  // A runner with no readable quota starts with a plain notice instead of the windows check.
  write(path.join(root, 'opencode'), `#!/bin/sh
cat >/dev/null
echo ok > change.txt
echo '{"type":"step_finish","part":{"tokens":{"input":1,"output":1},"cost":0.01}}'
`);
  const shown = first('--task', 'demo/a', '--runner', 'opencode');
  assert.match(shown.stdout + shown.stderr, /can't read opencode's quota[^]*stops it at \$3\.00/, 'the preview says so before any start');
  const start = shown.stdout.split('\n').find(line => line.includes(' --start '));
  assert.match(start, / --runner opencode$/);
  const other = first('--task', 'demo/a', '--start', start.match(/--start ([a-f0-9]+)/)[1], '--runner', 'opencode');
  assert.equal(other.status, 0, other.stderr + other.stdout);
  assert.match(other.stderr + other.stdout, /can't read opencode's quota[^]*stops it at \$3\.00/);
  assert.match(other.stdout, /Submitted demo\/a/);
  // Hermes is held: no preview or start, and never unattended, since nothing caps its spend.
  write(path.join(root, 'hermes'), '#!/bin/sh\necho called > "$CODEX_HOME/hermes-called"\n');
  assert.match(first('--task', 'demo/a', '--runner', 'hermes').stderr, /Use swarm first/);
  const held = spawnSync(process.execPath, [bin, 'run', '--repo', repo, '--runner', 'hermes'], { env, encoding: 'utf8' });
  assert.match(held.stderr, /does not run hermes unattended/);
  assert.equal(fs.existsSync(path.join(root, 'hermes-called')), false);
});
