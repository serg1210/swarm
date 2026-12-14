import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { permissionProfile, versionProblem, agentEnv, buildArgs as codexArgs, userTmpRoots, codexInstall, sandboxProblem } from '../src/runners/codex.mjs';
import { pruneWork } from '../src/repo.mjs';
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
  // Where runAgent puts it: SWARM_HOME/tmp, beside other attempts' temp folders.
  fs.mkdirSync(path.join(root, 'tmp', 'base-other'), { recursive: true });
  fs.writeFileSync(path.join(root, 'tmp', 'base-other', 'other.txt'), 'SECRET');
  const tmpDir = fs.mkdtempSync(path.join(root, 'tmp', 'codex-'));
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
    for (const outside of [path.join(root, 'identity.json'), 'link.txt', path.join(userTmp, 'secret.txt'), path.join(root, 'tmp', 'base-other', 'other.txt')]) {
      const out = sh(p, `cat ${JSON.stringify(outside)}`);
      assert.ok(out.status !== 0 && !/SECRET/.test(out.stdout), `cannot read ${outside} ${what}`);
    }
    assert.notEqual(sh(p, `echo x > ${JSON.stringify(path.join(root, 'w.txt'))}`).status, 0, `no write beside the clone ${what}`);
    assert.notEqual(sh(p, 'echo x > .git/hooktest').status, 0, `.git is read-only ${what}`);
    assert.equal(sh(p, 'echo x > out.txt').status === 0, !readOnly, `clone writable unless read-only ${what}`);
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
  assert.throws(() => permissionProfile({ ...opts, cwd: path.join(crowded, 'task'), home: crowded }), /Too many files beside the work directory.*Remove old work directories in .*crowded/);
  // Measured in bytes, as the system counts an argument: these names are under the limit in characters only.
  const wide = path.join(root, 'wide');
  fs.mkdirSync(path.join(wide, 'task'), { recursive: true });
  const name = (i) => `${'ñ'.repeat(40)}${String(i).padStart(4, '0')}`;
  const rule = `${JSON.stringify(path.join(wide, name(0)))}="none", `;
  const count = Math.ceil(100_000 / Buffer.byteLength(rule)) + 5;
  assert.ok(count * rule.length < 98_000, 'the names fit in characters');
  for (let i = 0; i < count; i++) fs.writeFileSync(path.join(wide, name(i)), '');
  assert.throws(() => permissionProfile({ ...opts, cwd: path.join(wide, 'task'), tmpDir: path.join(wide, 'task-tmp'), home: wide }), /Too many files/);
  // A directory on the clone's path that cannot be listed is refused, not left open.
  fs.chmodSync(path.join(home, 'locked'), 0o311);
  assert.throws(() => permissionProfile({ ...opts, cwd: path.join(home, 'locked', 'task') }), /Cannot list .*locked/);
});

test('with TMPDIR unset, the user\'s own temp folder on macOS is still closed', { skip: process.platform !== 'darwin' && 'macOS only' }, (t) => {
  const saved = process.env.TMPDIR;
  t.after(() => { process.env.TMPDIR = saved; });
  delete process.env.TMPDIR;
  const own = fs.realpathSync(spawnSync('getconf', ['DARWIN_USER_TEMP_DIR'], { encoding: 'utf8' }).stdout.trim());
  assert.ok(userTmpRoots().includes(path.dirname(own)), `${userTmpRoots()} has ${path.dirname(own)}`);
});

test('the Codex agent\'s shell gets no proxy, key, secret or token variable', (t) => {
  const args = codexArgs({ cwd: '/w', tmpDir: '/w-tmp' });
  const exclude = args[args.findIndex((a) => a.startsWith('shell_environment_policy.exclude='))];
  assert.ok(exclude, 'the exclude list is passed');
  if (!canNest) return t.skip('no nested codex sandbox here');
  const r = spawnSync('codex', ['sandbox', '-P', ':workspace', '-C', os.tmpdir(), '-c', exclude, '--', '/usr/bin/env'], {
    encoding: 'utf8', env: { ...process.env, HTTPS_PROXY: 'http://user:pass@proxy:1', all_proxy: 'socks5://user:pass@p:2', OPENAI_API_KEY: 'k', CODEX_ACCESS_TOKEN: 't', MY_SECRET: 's' },
  });
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stdout, /user:pass|OPENAI_API_KEY|CODEX_ACCESS_TOKEN|MY_SECRET/);
});

test('week-old work directories are pruned, except held submissions and active sessions', (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-prune-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const parent = path.join(home, 'work', 'slug');
  const dirs = Object.fromEntries(['old', 'fresh', 'held', 'session', 'ended'].map((n) => [n, path.join(parent, n)]));
  for (const d of Object.values(dirs)) fs.mkdirSync(d, { recursive: true });
  const week = new Date(Date.now() - 8 * 24 * 3_600_000);
  for (const n of ['old', 'held', 'session', 'ended']) fs.utimesSync(dirs[n], week, week);
  const save = (sub, name, entry) => { fs.mkdirSync(path.join(home, sub), { recursive: true }); fs.writeFileSync(path.join(home, sub, `${name}.json`), JSON.stringify(entry)); };
  save('outbox', 'a', { workDir: dirs.held });
  save('sessions', 'b', { status: 'active', workDir: dirs.session });
  save('sessions', 'c', { status: 'submitted', workDir: dirs.ended });
  pruneWork(parent, { home });
  assert.deepEqual(fs.readdirSync(parent).sort(), ['fresh', 'held', 'session']);
});

test('pruning keeps a held submission when the work folder is given as a relative path', (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-prune-rel-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const held = path.join(home, 'work', 'slug', 'held');
  fs.mkdirSync(held, { recursive: true });
  const week = new Date(Date.now() - 8 * 24 * 3_600_000);
  fs.utimesSync(held, week, week);
  fs.mkdirSync(path.join(home, 'outbox'));
  fs.writeFileSync(path.join(home, 'outbox', 'a.json'), JSON.stringify({ workDir: held }));
  pruneWork(path.relative(process.cwd(), path.join(home, 'work', 'slug')), { home });
  assert.ok(fs.existsSync(held));
});

test('the Codex install stays readable: on Linux its sandbox runs the Codex binary', (t) => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-install-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const pkg = path.join(root, '.npm-global', 'lib', 'node_modules', '@openai', 'codex');
  fs.mkdirSync(path.join(pkg, 'bin'), { recursive: true });
  fs.writeFileSync(path.join(pkg, 'bin', 'codex.js'), '');
  const bin = path.join(root, '.npm-global', 'bin');
  fs.mkdirSync(bin);
  fs.symlinkSync(path.join(pkg, 'bin', 'codex.js'), path.join(bin, 'codex'));
  assert.deepEqual(codexInstall(['/nonexistent', bin], root), [pkg]);
  assert.deepEqual(codexInstall(['/nonexistent'], root), []);
  // Never home, a folder right in it, or one with sign-ins or keys.
  const put = (file, link) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, ''); if (link) { fs.mkdirSync(link, { recursive: true }); fs.symlinkSync(file, path.join(link, 'codex')); } };
  put(path.join(root, '.codex', 'codex'));
  assert.deepEqual(codexInstall([path.join(root, '.codex')], root), [], '~/.codex/codex');
  put(path.join(root, '.local', 'share', 'codex'), path.join(root, 'shbin'));
  assert.deepEqual(codexInstall([path.join(root, 'shbin')], root), [], 'a link into ~/.local/share');
  put(path.join(root, '.local', 'share', 'tools', 'bin', 'codex'), path.join(root, 'shbin2'));
  assert.deepEqual(codexInstall([path.join(root, 'shbin2')], root), [], 'deeper inside ~/.local/share');
  put(path.join(root, 'codex'));
  assert.deepEqual(codexInstall([root], root), [], '~/codex');
  put(path.join(root, 'x', 'codex'), path.join(root, 'xbin'));
  assert.deepEqual(codexInstall([path.join(root, 'xbin')], root), [], 'a folder right in home');
  put(path.join(root, '.local', 'bin', 'codex'));
  assert.deepEqual(codexInstall([path.join(root, '.local', 'bin')], root), [path.join(root, '.local', 'bin')], '~/.local/bin is fine');
  const clone = path.join(root, 'work', 'task');
  fs.mkdirSync(clone, { recursive: true });
  const p = permissionProfile({ cwd: clone, tmpDir: `${clone}-tmp`, home: root, tmpRoots: [], binDirs: [bin], readDirs: codexInstall([bin], root) });
  assert.ok(!p.includes(`${JSON.stringify(path.join(root, '.npm-global'))}="none"`), 'the install is not closed');
  assert.ok(p.includes(`${JSON.stringify(path.join(root, '.npm-global', 'bin'))}="none"`), 'its neighbours are');
});

test('a Codex sandbox that cannot start here refuses the run before any model call', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-sbx-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const stub = (body) => fs.writeFileSync(path.join(dir, 'codex'), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  const check = () => sandboxProblem(dir, ['exec', '-c', 'default_permissions="swarm"', '-C', dir, '-'], { PATH: `${dir}:/usr/bin:/bin` });
  stub('[ "$1 $2 $3" = "sandbox -P swarm" ] && exit 0; exit 9');
  assert.equal(await check(), null);
  stub("echo \"bwrap: loopback: Failed RTM_NEWADDR: Operation not permitted\" >&2; exit 1");
  assert.match(await check(), /does not start on this machine.*RTM_NEWADDR.*user namespaces/);
  assert.match(await check(), /sudo sysctl kernel\.apparmor_restrict_unprivileged_userns=0.*seccomp=unconfined/);
  stub("echo \"error: unexpected argument '-P' found\" >&2; exit 2");
  assert.equal(await check(), null);
});

test('the Claude runner keeps its file tools inside the working directory', () => {
  // --restricted confines Read, Glob and Grep to the working directories; no --add-dir widens them.
  for (const readOnly of [false, true]) {
    const args = claudeArgs({ readOnly });
    assert.ok(args.includes('--restricted'));
    assert.ok(!args.includes('--add-dir'));
  }
});
