// The real `swarm boost` loop over a local git board with the mock runner. No network, no model.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'swarm.mjs');
const GIT_ENV = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid', GIT_CONFIG_GLOBAL: '/dev/null' };
// As in e2e.test.mjs: no nested OS sandboxes, and CI machines may have none.
const nested = Boolean(process.env.SWARM_SANDBOX) || (process.platform !== 'darwin' && process.env.SWARM_TEST_SANDBOX !== 'auto');
const SANDBOX = nested ? ['--unsafe-no-sandbox'] : [];

test('a boost between the minimum and two attempts\' worth runs once, with one attempt', (t) => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-boost-loop-')));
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
  const git = (args, cwd) => assert.equal(spawnSync('git', args, { cwd, env: { ...process.env, ...GIT_ENV } }).status, 0, args.join(' '));
  git(['init', '-q', '-b', 'main'], seed);
  git(['add', '-A'], seed);
  git(['commit', '-qm', 'seed'], seed);
  const remote = path.join(tmp, 'remote.git');
  git(['clone', '-q', '--bare', seed, remote], tmp);
  const boost = (usd, cost = 0) => {
    const r = spawnSync(process.execPath, [BIN, 'boost', '--usd', usd, '--repo', remote, '--runner', 'mock', '--dry-run', ...SANDBOX], {
      env: { ...process.env, ...GIT_ENV, NO_COLOR: '1', SWARM_HOME: path.join(tmp, `home-${usd}-${cost}`), SWARM_MOCK_CMD: "echo 'export const one = () => 1;' > src/one.mjs", SWARM_MOCK_COST: String(cost) },
      encoding: 'utf8', timeout: 60000,
    });
    return { code: r.status, out: r.stdout + r.stderr };
  };

  const dry = spawnSync(process.execPath, [BIN, 'run', '--repo', remote, '--runner', 'mock', '--dry-run', ...SANDBOX], {
    env: { ...process.env, ...GIT_ENV, NO_COLOR: '1', SWARM_HOME: path.join(tmp, 'home-dry'), SWARM_MOCK_CMD: "echo 'export const one = () => 1;' > src/one.mjs" },
    encoding: 'utf8', timeout: 60000,
  });
  assert.equal(dry.status, 0, dry.stderr);
  assert.match(dry.stdout + dry.stderr, /Session: 0 submitted, 1 dry run,/);

  const small = boost('0.4');
  assert.equal(small.code, 0, small.out);
  assert.match(small.out, /Boost: .*0 submitted/);
  assert.match(small.out, /\$0\.40 left: 1 attempt\(s\) instead of 2, since each needs at least \$0\.25/);
  assert.equal(small.out.match(/working \(attempt/g)?.length, 1, small.out);
  assert.match(small.out, /working \(attempt 1\/1, budget \$0\.40\)/);

  const tiny = boost('0.2');
  assert.notEqual(tiny.code, 0);
  assert.match(tiny.out, /--usd needs at least \$0\.25/);
  assert.doesNotMatch(tiny.out, /working \(attempt/);

  // What stops the loop is said plainly: all of it spent, or too little left for another run.
  assert.match(boost('0.4', 0.4).out, /Boost spent\./);
  const rest = boost('0.4', 0.3).out;
  assert.match(rest, /less than \$0\.25 of the boost is left/);
  assert.doesNotMatch(rest, /Boost spent/);
});
