import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('../../../../', import.meta.url));
const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-prove-command-')));
const root = path.join(base, 'repo');
test.after(() => fs.rmSync(base, { recursive: true, force: true }));

const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null' } });
const write = (file, text) => {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), text);
};
function swarm(...args) {
  const res = spawnSync(process.execPath, [path.join(source, 'bin', 'swarm.mjs'), ...args], {
    cwd: root, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1', SWARM_NO_AUTO_UPDATE: '1', SWARM_HOME: path.join(base, 'home') },
  });
  return { code: res.status, out: res.stdout, all: res.stdout + res.stderr };
}
const prove = (...args) => swarm('prove', ...args, '--unsafe-no-sandbox');

test.before(() => {
  write('value.txt', 'bad\n');
  write('.swarm/projects/p/project.json', JSON.stringify({ name: 'P', paths: ['value.txt'], verify: [{ name: 'suite', run: 'true' }] }));
  const task = (id, verify) => write(`.swarm/projects/p/tasks/${id}.md`, `---\ntitle: ${id}\nverify: ${JSON.stringify(verify)}\n---\n## Goal\n\nx\n`);
  task('fix', ['grep good value.txt']);
  task('done', ['grep bad value.txt']);
  git('init', '-q');
  git('add', '-A');
  git('-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'start');
  for (const [name, text] of [['good', 'good\n'], ['wrong', 'worse\n']]) {
    write('value.txt', text);
    const patch = git('diff');
    git('checkout', '-q', '--', '.');
    write(`${name}.patch`, patch);
  }
});

test('the command says whether the check fails today, and its exit code agrees', () => {
  const open = prove('p/fix');
  assert.match(open.out, /^fails today: yes$/m, open.all);
  assert.equal(open.code, 0, open.all);
  const done = prove('p/done');
  assert.match(done.out, /^fails today: no$/m, done.all);
  assert.equal(done.code, 1);
});

test('--patch is read from the current directory and decides the result', () => {
  const good = prove('p/fix', '--patch', 'good.patch');
  assert.match(good.out, /^passes with the patch: yes$/m, good.all);
  assert.equal(good.code, 0);
  const wrong = prove('p/fix', '--patch', 'wrong.patch');
  assert.match(wrong.out, /^passes with the patch: no$/m, wrong.all);
  assert.equal(wrong.code, 1);
  assert.equal(git('diff'), '', 'the checkout was changed');
});

test('--json prints the same facts and nothing else', () => {
  for (const [patch, proven] of [['good.patch', true], ['wrong.patch', false]]) {
    const res = prove('p/fix', '--patch', patch, '--json');
    assert.doesNotMatch(res.all, /Unknown command/);
    const facts = JSON.parse(res.out);
    assert.deepEqual([facts.task, facts.failsToday, facts.passesWithPatch, facts.proven], ['p/fix', true, proven, proven]);
    assert.equal(res.code, proven ? 0 : 1);
  }
});

test('a missing or unknown task fails with a useful line', () => {
  for (const args of [[], ['p/fix', 'p/done']]) {
    const res = prove(...args);
    assert.notEqual(res.code, 0);
    assert.doesNotMatch(res.all, /Unknown command/);
    assert.match(res.all, /swarm prove <project\/task>/);
  }
  const unknown = prove('p/nothing');
  assert.notEqual(unknown.code, 0);
  assert.match(unknown.all, /p\/nothing/);
});

test('the help, the README and the project guide name the command', () => {
  const help = swarm('--help');
  assert.match(help.out, /^ +swarm prove <project\/task>.*--patch/m);
  assert.match(help.out, /^ +swarm lint /m, 'the other commands stay');
  assert.match(fs.readFileSync(path.join(source, 'README.md'), 'utf8'), /^\|.*`swarm prove /m);
  const guide = /^### Prove the check can fail\n([\s\S]*?)(?=^#{2,3} )/m.exec(fs.readFileSync(path.join(source, 'docs/PROJECT-GUIDE.md'), 'utf8'))[1];
  assert.match(guide, /swarm prove /);
  assert.match(guide, /--patch/);
  assert.match(guide, /node --test \.swarm\/projects\/catalog\/tasks\/missing-items\.test\.mjs/, 'the example stays');
});

test('the check runs in the sandbox that was asked for', () => {
  const res = swarm('prove', 'p/fix', '--sandbox', 'no-such-sandbox');
  assert.notEqual(res.code, 0);
  assert.match(res.all, /no-such-sandbox/);
  assert.doesNotMatch(res.all, /fails today/);
});
