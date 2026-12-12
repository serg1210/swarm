import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const bin = fileURLToPath(new URL('../bin/swarm.mjs', import.meta.url));

test('a second checkout can qualify locally without running a project command or getting listed', t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'second-checkout-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const cwd = path.join(tmp, 'demo');
  const dir = path.join(cwd, '.swarm/projects/alpha');
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  const env = { ...process.env, SWARM_NO_AUTO_UPDATE: '1', SWARM_HOME: path.join(tmp, 'home'), GIT_CONFIG_GLOBAL: '/dev/null' };
  const git = (...args) => {
    const r = spawnSync('git', args, { cwd, env, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  const check = (...args) => spawnSync(process.execPath, [bin, 'readiness', '--project', 'alpha', '--json', ...args], { cwd, env, encoding: 'utf8' });
  const output = (n, code = 1) => {
    const res = check('--reviewers', String(n));
    assert.equal(res.status, code, res.stderr);
    return JSON.parse(res.stdout);
  };
  git('init', '-q', '-b', 'main');
  const manifest = (network, verify = [{ name: 'test', run: 'touch should-never-run' }]) => fs.writeFileSync(path.join(dir, 'project.json'),
    JSON.stringify({ verify, sandbox: { network }, review: { quorum: 1, tiers: [{ paths: ['src/c.js'], quorum: 2 }] } }));
  const task = (id, status) => fs.writeFileSync(path.join(dir, 'tasks', id + '.md'),
    '---\ntitle: Example\nsize: S\npaths: ["src/' + id + '.js"]\nstatus: ' + status + '\n---\nExercise the fixture.');
  manifest(false, []);
  for (const id of ['a', 'b', 'c']) task(id, 'ready');
  task('d', 'draft');
  assert.match(output(2).blockers.join(' '), /no verify/);
  manifest(true);
  assert.equal(output(2).offlineConfigured, false);
  manifest(false);
  assert.match(output(0).blockers.join(' '), /independent/);
  assert.match(output(1).blockers.join(' '), /approval/);
  assert.notEqual(check('--reviewers', '1.5').status, 0);
  git('add', '.');
  git('-c', 'user.name=Tester', '-c', 'user.email=demo@example.org', 'commit', '-qm', 'test project');
  const result = output(2, 0);
  assert.equal(result.localPass, true);
  assert.deepEqual(result.starters, ['alpha/a', 'alpha/b', 'alpha/c']);
  assert.match(result.evidence.join(' '), /fork PR/);
  assert.equal(git('status', '--porcelain'), '');
  assert.equal(fs.existsSync(env.SWARM_HOME), false);
  const done = path.join(cwd, '.swarm/receipts/alpha/a');
  fs.mkdirSync(done, { recursive: true });
  fs.writeFileSync(path.join(done, 'done.json'), '{}');
  assert.match(output(2).blockers.join(' '), /three distinct/);
});
