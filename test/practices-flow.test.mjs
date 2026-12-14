import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateKeyPairSync } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { buildReceipt } from '../src/receipt.mjs';
import { reverify } from '../src/review.mjs';
import { fingerprint } from '../src/identity.mjs';
import { loadProject, receiptPath } from '../src/project.mjs';
import { diffSummary, practiceReport } from '../src/verify.mjs';
import { withPractices } from '../src/practices.mjs';

const bin = fileURLToPath(new URL('../bin/swarm.mjs', import.meta.url));
function sample(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'practice-git-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const cwd = path.join(dir, 'repo');
  const env = { ...process.env, SWARM_HOME: path.join(dir, 'home'), SWARM_HANDLE: 'test', SWARM_NO_AUTO_UPDATE: '1',
    GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.org',
    GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.org' };
  delete env.SWARM_IDENTITY;
  const write = (file, contents) => {
    fs.mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true });
    fs.writeFileSync(path.join(cwd, file), contents);
  };
  const git = (...args) => {
    const r = spawnSync('git', args, { cwd, env, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  const cli = (...args) => spawnSync(process.execPath, [bin, ...args], { cwd, env, encoding: 'utf8' });
  const root = '.swarm/projects/p/';
  write(root + 'project.json', JSON.stringify({ name: 'Project', paths: ['**'], verify: [{ name: 'test', run: 'true' }] }));
  write(root + 'tasks/strict.md', '---\ntitle: Strict\n---\nDo it.');
  write(root + 'tasks/loose.md', '---\ntitle: Loose\ndependencies: true\n---\nDo it.');
  write('package.json', '{"dependencies":{"lib":"1"}}');
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-qm', 'seed');
  return { cwd, git, cli, write, env, base: git('rev-parse', 'HEAD') };
}

test('the signed receipt controls the task, and checks read blobs even after the working copy changes', async t => {
  const { cwd, git, cli, write, base } = sample(t);
  const project = loadProject(cwd, 'p');
  const task = project.tasks.find(t => t.id === 'strict');
  write('package.json', '{"dependencies":{"lib":"file:../local"}}');
  write('lib with spaces/package.json', '{"dependencies":{"lib":"workspace:*"}}');
  git('add', '-A');
  write('package.json', '{}');
  const failed = (await practiceReport(cwd, { base, task })).findings.filter(f => f.level === 'fail');
  assert.equal(failed.length, 2);
  git('commit', '-qm', 'Change\n\nSwarm-Task: p/loose');
  const work = git('rev-parse', 'HEAD');
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const pub = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  const identity = { id: fingerprint(pub), handle: 'test', publicKey: pub, privateKey: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64') };
  const receipt = buildReceipt({ project, task, base, work, tree: git('rev-parse', 'HEAD^{tree}'),
    diff: await diffSummary(cwd, base, work), agent: {}, usage: {}, verify: { results: [] }, attempts: 1, sandbox: 'none', identity });
  const file = receiptPath('p', 'strict', identity.id);
  write(file, JSON.stringify(receipt));
  git('add', file);
  git('commit', '-qm', 'Receipt');
  const check = cli('practices', '--base', base, '--json');
  assert.equal(check.status, 1, check.stderr);
  assert.equal(JSON.parse(check.stdout).task, 'p/strict');
  assert.equal(JSON.parse(check.stdout).findings.filter(f => f.code === 'unexpected-dependency').length, 2);
  const ci = cli('ci', '--base', base, '--title', '[swarm] p/strict', '--unsafe-no-sandbox');
  assert.equal(ci.status, 1);
  assert.match(ci.stdout, /unexpected-dependency/);
  git('update-ref', 'refs/remotes/origin/main', base);
  for (const runChecks of [true, false]) {
    const review = await reverify({ mirror: { dir: cwd, branch: 'main' }, head: git('rev-parse', 'HEAD'), runChecks });
    assert.equal(review.ok, false);
    assert.match(review.problems.join(' '), /unapproved dependency/);
    assert.equal(review.workDir, null);
  }
  write(file, JSON.stringify({ ...receipt, agent: { model: 'wrong' } }));
  git('add', file);
  git('commit', '--amend', '-q', '--no-edit');
  const invalid = cli('practices', '--base', base, '--head', git('rev-parse', 'HEAD'), '--json');
  assert.equal(invalid.status, 1);
  assert.match(invalid.stdout, /bad signature/);
  assert.doesNotMatch(invalid.stdout, /unexpected-dependency/);
});

test('a failed worker gets a second attempt with feedback and only the corrected change is submitted', t => {
  const { cwd, cli, env, git } = sample(t);
  env.SWARM_MOCK_CMD = [
    'if echo "$SWARM_PROMPT" | grep -q "Remove the unapproved dependency"; then',
    '  echo "{}" > package.json',
    'else',
    '  echo \'{"dependencies":{"lib":"file:../local"}}\' > package.json',
    'fi',
  ].join('\n');
  const result = cli('run', '--repo', cwd, '--task', 'p/strict', '--runner', 'mock', '--unsafe-no-sandbox');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Practice check failed/);
  assert.match(result.stdout, /Submitted p\/strict/);
  const ref = git('for-each-ref', '--format=%(refname)', 'refs/heads/swarm');
  assert.equal(git('show', ref + ':package.json'), '{}');
});

test('shell sessions can fix a practice failure before anything is published', t => {
  const { cwd, git, cli, env } = sample(t);
  env.SWARM_UNSAFE_NO_SANDBOX = '1';
  const begin = cli('task', 'begin', '--repo', cwd, '--task', 'p/strict', '--agent', 'test-shell');
  assert.equal(begin.status, 0, begin.stderr);
  const { session, workDir } = JSON.parse(begin.stdout);
  const finish = () => cli('task', 'finish', '--session', session, '--summary', 'Change dependencies');
  fs.writeFileSync(path.join(workDir, 'package.json'), '{"dependencies":{"lib":"file:../local"}}');
  const bad = finish();
  assert.equal(bad.status, 1, bad.stderr);
  const result = JSON.parse(bad.stdout);
  assert.equal(result.failedStep, 'practices');
  assert.equal(result.final, false);
  assert.match(result.problem, /unapproved dependency/);
  assert.equal(git('for-each-ref', '--format=%(refname)', 'refs/heads/swarm'), '');
  fs.writeFileSync(path.join(workDir, 'package.json'), '{}');
  const good = finish();
  assert.equal(good.status, 0, good.stderr);
  assert.equal(JSON.parse(good.stdout).ok, true);
  const branch = git('for-each-ref', '--format=%(refname)', 'refs/heads/swarm');
  assert.equal(git('show', branch + ':package.json'), '{}');
});

test('a long summary still leaves room for the checks', () => {
  const body = withPractices('x'.repeat(8000), [{ level: 'warn', code: 'untested-change', message: 'Check tests' }]);
  assert.ok(body.length <= 6000);
  assert.match(body, /Practice checks[\s\S]+untested-change/);
});

test('public CI checks changed npm ranges in ordinary and signed PRs, while local CI stays offline', async t => {
  const { cwd, git, cli, write, base, env } = sample(t);
  const project = loadProject(cwd, 'p');
  const task = project.tasks.find(t => t.id === 'strict');
  write('package.json', '{"dependencies":{"lib":"^2.0.0"}}');
  git('add', '.');
  git('commit', '-qm', 'Change range');
  const work = git('rev-parse', 'HEAD');
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const pub = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  const identity = { id: fingerprint(pub), handle: 'test', publicKey: pub, privateKey: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64') };
  const receipt = buildReceipt({ project, task, base, work, tree: git('rev-parse', 'HEAD^{tree}'),
    diff: await diffSummary(cwd, base, work), agent: {}, usage: {}, verify: { results: [] }, attempts: 1, sandbox: 'none', identity });
  write(receiptPath('p', 'strict', identity.id), JSON.stringify(receipt));
  git('add', '.');
  git('commit', '-qm', 'Receipt');
  const mock = "globalThis.fetch = async url => { console.error('looked up ' + url); return {ok:true,json:async()=>({'dist-tags':{latest:'2.1.0'},versions:{'2.1.0':{deprecated:'gone'}}})} }";
  env.NODE_OPTIONS = '--import=data:text/javascript,' + encodeURIComponent(mock).replaceAll("'", '%27');
  for (const title of ['Change range', '[swarm] p/strict']) {
    const args = ['ci', '--base', base, '--title', title, '--unsafe-no-sandbox'];
    const offline = cli(...args);
    assert.equal(offline.status, 0, offline.stdout + offline.stderr);
    assert.doesNotMatch(offline.stderr, /looked up/);
    const online = cli(...args, '--registry', 'public');
    assert.equal(online.status, 1, online.stdout + online.stderr);
    assert.ok(online.stderr.includes('looked up https://registry.npmjs.org/lib'), online.stderr);
    assert.match(online.stdout, /deprecated-dependency/);
  }
});
