import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { permissionProfile, versionProblem, agentEnv } from '../src/runners/codex.mjs';
import { buildArgs as claudeArgs } from '../src/runners/claude.mjs';

// `codex sandbox -P` came after 0.131.0, so older ones skip the live check too.
const hasCodex = /--permission-profile/.test(spawnSync('codex', ['sandbox', '--help'], { encoding: 'utf8' }).stdout ?? '');
// Inside Swarm's own seatbelt verify sandbox a nested sandbox cannot start (sandbox_apply: Operation not permitted).
const canNest = hasCodex && !/Operation not permitted/.test(spawnSync('codex', ['sandbox', '--', '/usr/bin/true'], { encoding: 'utf8' }).stderr ?? '');

test('a Codex older than permission profiles is refused with the version to update to', () => {
  for (const ok of ['codex-cli 0.131.0', 'codex-cli 0.169.1', 'codex-cli 1.0.0', 'codex-cli 0.178.0-alpha.5']) assert.equal(versionProblem(ok), null, ok);
  for (const old of ['codex-cli 0.130.0', 'codex-cli 0.99.12', '', 'private-data']) {
    assert.match(versionProblem(old), /^Update Codex to 0\.131\.0 or later/, old);
  }
  assert.match(versionProblem('codex-cli 0.130.0'), /\(this is 0\.130\.0\)/);
});

// A real check of the profile through Codex's own sandbox, no model call: skipped where Codex is not installed.
test('the Codex profile reads and writes only the clone and its temp directory', { skip: (!hasCodex && 'codex not installed') || (!canNest && 'already inside a sandbox') }, (t) => {
  // Under the home directory, like ~/.swarm/work.
  const root = fs.mkdtempSync(path.join(os.homedir(), '.swarm-readtest-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const clone = path.join(root, 'work', 'task');
  fs.mkdirSync(path.join(clone, '.git'), { recursive: true });
  fs.writeFileSync(path.join(clone, 'in.txt'), 'INSIDE');
  fs.writeFileSync(path.join(clone, 'tmp.test.mjs'), "import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; fs.writeFileSync(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'x-')), 'f'), '1');");
  fs.writeFileSync(path.join(root, 'identity.json'), 'SECRET');
  fs.symlinkSync(path.join(root, 'identity.json'), path.join(clone, 'link.txt'));
  const userTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-user-tmp-')); // the volunteer's own $TMPDIR
  t.after(() => fs.rmSync(userTmp, { recursive: true, force: true }));
  fs.writeFileSync(path.join(userTmp, 'secret.txt'), 'SECRET');
  const tmpDir = fs.mkdtempSync(`${clone}-tmp-`);
  const codexHome = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-codex-home-'));
  t.after(() => fs.rmSync(codexHome, { recursive: true, force: true }));
  const sh = (profile, script) => spawnSync('codex', ['sandbox', '-P', 'swarm', '-C', clone, '-c', profile, '--', '/bin/sh', '-c', script], {
    cwd: clone, encoding: 'utf8', timeout: 60000,
    env: agentEnv(tmpDir, { ...process.env, CODEX_HOME: codexHome }),
  });
  for (const readOnly of [false, true]) {
    const p = permissionProfile({ cwd: clone, tmpDir, readOnly });
    const what = `(readOnly ${readOnly})`;
    const inside = sh(p, 'cat in.txt');
    assert.equal(inside.stdout, 'INSIDE', `reads the clone ${what}: ${inside.stderr}`);
    for (const outside of [path.join(root, 'identity.json'), 'link.txt', path.join(userTmp, 'secret.txt')]) {
      const out = sh(p, `cat ${JSON.stringify(outside)}`);
      assert.ok(out.status !== 0 && !/SECRET/.test(out.stdout), `cannot read ${outside} ${what}`);
    }
    assert.notEqual(sh(p, `echo x > ${JSON.stringify(path.join(root, 'w.txt'))}`).status, 0, `no write beside the clone ${what}`);
    assert.notEqual(sh(p, 'echo x > .git/hooktest').status, 0, `.git is read-only ${what}`);
    assert.equal(sh(p, 'echo x > out.txt').status, readOnly ? 1 : 0, `clone writable unless read-only ${what}`);
    const node = sh(p, `${JSON.stringify(process.execPath)} tmp.test.mjs`);
    assert.equal(node.status, 0, `node can make temp files in $TMPDIR ${what}: ${node.stderr}`);
  }
});

test('the Codex agent gets an allowlisted environment', () => {
  const env = agentEnv('/w-tmp', { PATH: '/bin', HOME: '/h', LC_ALL: 'C', CODEX_HOME: '/c', OPENAI_API_KEY: 'k', HTTPS_PROXY: 'p',
    DB_PASSWORD: 'x', PASSWORD: 'x', DATABASE_URL: 'x', AWS_SECRET_ACCESS_KEY: 'x', GITHUB_TOKEN: 'x', SWARM_HOME: 'x' });
  assert.deepEqual(Object.keys(env).sort(), ['CODEX_HOME', 'GIT_CONFIG_GLOBAL', 'HOME', 'HTTPS_PROXY', 'LC_ALL', 'OPENAI_API_KEY', 'PATH', 'TEMP', 'TMP', 'TMPDIR']);
  assert.equal(env.TMPDIR, '/w-tmp');
});

test('the Codex profile closes temp folders and global npmrc files, and fails closed', { skip: process.getuid?.() === 0 && 'root can list anything' }, (t) => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-profile-')));
  t.after(() => { fs.chmodSync(path.join(root, 'home', 'locked'), 0o755); fs.rmSync(root, { recursive: true, force: true }); });
  const home = path.join(root, 'home');
  const clone = path.join(home, 'work', 'task');
  fs.mkdirSync(clone, { recursive: true });
  fs.mkdirSync(path.join(home, 'locked', 'task'), { recursive: true });
  fs.writeFileSync(path.join(home, '.npmrc'), '');
  const opts = { cwd: clone, tmpDir: `${clone}-tmp`, home, readDirs: [], tmpRoots: [path.join(root, 'tmp')], binDirs: ['/opt/x/bin', '/opt/x/sbin'] };
  const p = permissionProfile(opts);
  for (const denied of [path.join(root, 'tmp'), path.join(home, '.npmrc'), '/opt/x/etc/npmrc']) assert.ok(p.includes(`${JSON.stringify(denied)}="none"`), denied);
  assert.ok(!p.includes('"/opt/etc/npmrc"'), 'only prefixes of bin directories');
  // Too many neighbours for one command-line argument: refused, not truncated.
  const crowded = path.join(root, 'crowded');
  fs.mkdirSync(path.join(crowded, 'task'), { recursive: true });
  for (let i = 0; i < 3000; i++) fs.writeFileSync(path.join(crowded, `neighbour-file-${i}`), '');
  assert.throws(() => permissionProfile({ ...opts, cwd: path.join(crowded, 'task'), home: crowded }), /Too many files beside the work directory/);
  // A directory on the clone's path that cannot be listed is refused, not left open.
  fs.chmodSync(path.join(home, 'locked'), 0o311);
  assert.throws(() => permissionProfile({ ...opts, cwd: path.join(home, 'locked', 'task') }), /Cannot list .*locked/);
});

test('the Claude runner keeps its file tools inside the working directory', () => {
  // --restricted confines Read, Glob and Grep to the working directories; no --add-dir widens them.
  for (const readOnly of [false, true]) {
    const args = claudeArgs({ readOnly });
    assert.ok(args.includes('--restricted'));
    assert.ok(!args.includes('--add-dir'));
  }
});
