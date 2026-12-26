// `swarm ci` on real branches: what a pull request is checked as must not depend on its title alone.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const bin = path.resolve(import.meta.dirname, '../../../../bin/swarm.mjs');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-receipt-'));
test.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));

const env = { ...process.env, HOME: root, SWARM_HOME: path.join(root, 'home'), SWARM_HANDLE: 'w', SWARM_UNSAFE_NO_SANDBOX: '1', SWARM_NO_AUTO_UPDATE: '1', NO_COLOR: '1',
  GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid' };
delete env.SWARM_IDENTITY;
delete env.NODE_TEST_CONTEXT;
const git = (cwd, ...args) => {
  const r = spawnSync('git', args, { cwd, env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
};
const swarm = (...args) => spawnSync(process.execPath, [bin, ...args], { cwd: root, env, encoding: 'utf8', timeout: 60_000 });
const put = (dir, file, text) => { fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true }); fs.writeFileSync(path.join(dir, file), text); };

const PINNED = '.swarm/projects/p/tasks/t.test.mjs';
const remote = path.join(root, 'remote.git');
const seed = path.join(root, 'seed');
git(root, 'init', '-q', '--bare', '-b', 'main', remote);
git(root, 'clone', '-q', remote, seed);
put(seed, '.swarm/projects/p/project.json', JSON.stringify({ paths: ['src/**'], verify: [{ name: 'syntax', run: 'node --check src/a.mjs' }] }));
put(seed, '.swarm/projects/p/tasks/t.md', `---\ntitle: T\npaths: ["src/a.mjs"]\nverify: ["node ${PINNED}"]\n---\nChange a.\n`);
put(seed, PINNED, "import { a } from '../../../../src/a.mjs';\nif (a !== 2) process.exit(1);\n");
put(seed, 'src/a.mjs', 'export const a = 1;\n');
git(seed, 'add', '-A');
git(seed, 'commit', '-qm', 'base');
git(seed, 'push', '-q', 'origin', 'HEAD:main');
const base = git(seed, 'rev-parse', 'HEAD');

// One real submission, made with the real commands.
const begun = JSON.parse(swarm('task', 'begin', '--repo', remote, '--task', 'p/t', '--agent', 'test').stdout);
put(begun.workDir, 'src/a.mjs', 'export const a = 2;\n');
const done = JSON.parse(swarm('task', 'finish', '--session', begun.session, '--summary', 'Changed a.').stdout);
assert.equal(done.ok, true, JSON.stringify(done));
const branch = git(remote, 'for-each-ref', '--format=%(refname:short)', 'refs/heads/swarm/');

const TITLES = ['[swarm] p/t: T', 'Tidy up a comment', '', 'swarm p/t: T'];
let n = 0;
/** A checkout of `from` with `change` applied on top of it, checked against `at` under a title. */
function pull(from, change = () => {}, at = base) {
  const dir = path.join(root, `pr-${++n}`);
  git(root, 'clone', '-q', remote, dir);
  git(dir, 'checkout', '-q', '--detach', from);
  change(dir);
  return (title) => {
    const r = swarm('ci', '--cwd', dir, '--base', at, '--title', title, '--unsafe-no-sandbox');
    return { passed: r.status === 0, text: r.stdout + r.stderr };
  };
}
const receiptIn = (dir) => git(dir, 'ls-files', '.swarm/receipts');
const commit = (dir, ...how) => { git(dir, 'add', '-A'); git(dir, 'commit', '-q', ...how); };

test('a valid submission passes under any title', () => {
  const ci = pull(`origin/${branch}`);
  for (const title of TITLES) {
    const r = ci(title);
    assert.ok(r.passed, `${title}: ${r.text}`);
    assert.ok(r.text.includes(`node ${PINNED}`), `the task's own check runs too: "${title}"`);
    assert.equal(r.text.includes('adds or alters a receipt'), !title.startsWith('[swarm] '), `the reason is given only when the title does not say it: "${title}"`);
  }
});

test('a [swarm] title without any receipt is still checked as a submission', () => {
  const ci = pull(base, (dir) => {
    put(dir, 'src/a.mjs', 'export const a = 2;\n');
    commit(dir, '-m', 'no receipt');
  });
  assert.equal(ci('[swarm] p/t: T').passed, false);
  assert.equal(ci('Tidy up a comment').passed, true);
});

test('a receipt commit that also changes the protected test fails under any title', () => {
  const ci = pull(`origin/${branch}`, (dir) => {
    fs.appendFileSync(path.join(dir, PINNED), '// changed\n');
    commit(dir, '--amend', '--no-edit');
  });
  for (const title of TITLES) assert.equal(ci(title).passed, false, `title: "${title}"`);
});

test('a receipt that does not belong to a valid submission fails under an ordinary title', () => {
  const merged = git(remote, 'rev-parse', branch);
  const cases = {
    'receipt without the two commit shape': pull(base, (dir) => {
      git(dir, 'checkout', '-q', merged, '--', '.');
      commit(dir, '-m', 'squashed');
    }),
    'made up receipt': pull(base, (dir) => {
      put(dir, '.swarm/receipts/p/t/0123456789abcdef.json', '{"kind":"receipt","v":1,"project":"p","task":"t"}');
      commit(dir, '-m', 'add');
    }),
    'altered receipt': pull(merged, (dir) => {
      const file = path.join(dir, receiptIn(dir));
      fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), attempts: 9 }));
      commit(dir, '-m', 'alter');
    }, merged),
    'copied receipt': pull(merged, (dir) => {
      fs.copyFileSync(path.join(dir, receiptIn(dir)), path.join(dir, '.swarm/receipts/p/t/copy.json'));
      commit(dir, '-m', 'copy');
    }, merged),
    'moved receipt': pull(merged, (dir) => {
      git(dir, 'mv', receiptIn(dir), '.swarm/receipts/p/t/moved.json');
      commit(dir, '-m', 'move');
    }, merged),
  };
  for (const [name, ci] of Object.entries(cases)) assert.equal(ci('Tidy up a comment').passed, false, name);
});

test('ordinary changes, and taking a merged submission back, still run the project checks only', () => {
  const merged = git(remote, 'rev-parse', branch);
  const passes = {
    'maintainer edits a protected test': pull(base, (dir) => {
      fs.appendFileSync(path.join(dir, PINNED), '// clearer\n');
      commit(dir, '-m', 'edit');
    }),
    'revert removes the receipt': pull(merged, (dir) => {
      git(dir, 'rm', '-q', receiptIn(dir));
      put(dir, 'src/a.mjs', 'export const a = 1;\n');
      commit(dir, '-m', 'revert');
    }, merged),
    // The branch started before the merge, so the receipt it lacks is not something it changed.
    'branch from before the merge': pull(base, (dir) => {
      put(dir, 'src/b.mjs', 'export const b = 1;\n');
      commit(dir, '-m', 'b');
    }, merged),
  };
  for (const [name, ci] of Object.entries(passes)) {
    const r = ci('Tidy up a comment');
    assert.ok(r.passed, `${name}: ${r.text}`);
    assert.ok(!r.text.includes('adds or alters a receipt'), name);
  }
  const broken = pull(base, (dir) => {
    put(dir, 'src/a.mjs', 'export const a = ;\n');
    commit(dir, '-m', 'broken');
  });
  assert.equal(broken('Tidy up a comment').passed, false, 'the project checks still run');
});
