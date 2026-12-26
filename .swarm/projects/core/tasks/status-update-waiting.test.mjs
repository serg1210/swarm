// A connector process that outlives an update, driven over stdio from an installed copy of Swarm.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import { TOOLS } from '../../../../src/mcp.mjs';
import { stageRelease, SNAPSHOT_DIR } from '../../../../src/update.mjs';

const repo = path.resolve(import.meta.dirname, '../../../..');

/** The files a plugin carries, as the given version. No `.git`, so it is not a development checkout. */
function copyOfSwarm(dir, version) {
  for (const d of ['src', 'site']) {
    fs.cpSync(path.join(repo, d), path.join(dir, d), { recursive: true, filter: (f) => fs.statSync(f).isDirectory() || /\.(mjs|json)$/.test(f) });
  }
  fs.mkdirSync(path.join(dir, 'cli'), { recursive: true });
  fs.copyFileSync(path.join(repo, 'bin/swarm.mjs'), path.join(dir, 'cli/swarm.mjs'));
  const pkg = JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8'));
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: pkg.name, version, type: 'module', swarm: pkg.swarm }));
  return dir;
}

function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'update-waiting-'));
  const children = [];
  t.after(() => {
    for (const c of children) c.kill('SIGKILL');
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 });
  });
  const home = path.join(root, 'home');
  const none = path.join(root, 'empty-path'); // no agent CLI, git or gh: nothing here goes online
  fs.mkdirSync(home);
  fs.mkdirSync(none);
  const plugin = copyOfSwarm(path.join(root, 'plugin'), '1.0.0');
  const env = { HOME: root, PATH: none, SWARM_HOME: home, SWARM_HANDLE: 'w', SWARM_REPO: path.join(root, 'no-repo'), SWARM_UNSAFE_NO_SANDBOX: '1', NO_COLOR: '1' };
  return {
    plugin,
    config: (c) => fs.writeFileSync(path.join(home, 'config.json'), JSON.stringify(c)),
    stage(version) {
      const mirror = path.join(root, `mirror-${version}`);
      copyOfSwarm(path.join(mirror, SNAPSHOT_DIR), version);
      assert.ok(stageRelease(mirror, { current: '1.0.0', home }));
    },
    /** Start the connector the way an app does. Returns a function that calls swarm_status in that process. */
    connect(extra = {}) {
      const child = spawn(process.execPath, [path.join(plugin, 'cli/swarm.mjs'), 'mcp'], { cwd: root, env: { ...env, ...extra }, stdio: ['pipe', 'pipe', 'ignore'] });
      children.push(child);
      const waiting = new Map();
      readline.createInterface({ input: child.stdout }).on('line', (l) => { const m = JSON.parse(l); waiting.get(m.id)?.(m.result); });
      let id = 0;
      return async () => {
        const result = await new Promise((resolve, reject) => {
          waiting.set(++id, resolve);
          child.once('exit', () => reject(new Error('the connector stopped')));
          child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'swarm_status', arguments: {} } }) + '\n');
        });
        assert.equal(result.isError, false, result.content[0].text);
        return JSON.parse(result.content[0].text);
      };
    },
  };
}

test('a running connector says that a newer release waits for a restart, and a restarted one runs it', async (t) => {
  const s = setup(t);
  const status = s.connect();
  const before = await status();
  assert.equal(before.version, '1.0.0');
  assert.equal(before.updateWaiting, undefined);

  s.stage('1.1.0');
  const during = await status();
  assert.equal(during.version, '1.0.0', 'the version that is running has not changed');
  assert.equal(during.updateWaiting?.version, '1.1.0');
  for (const part of ['1.0.0', '1.1.0', 'restart']) assert.ok(during.updateWaiting.note.includes(part), part);

  const restarted = s.connect();
  const after = await restarted();
  assert.equal(after.version, '1.1.0');
  assert.equal(after.installedPluginVersion, '1.0.0');
  assert.equal(after.updateWaiting, undefined);

  s.stage('1.2.0'); // the process that already runs a staged release can fall behind too
  assert.equal((await restarted()).updateWaiting?.version, '1.2.0');
});

test('nothing waits when a restart would not run the newer release', async (t) => {
  const s = setup(t);
  s.stage('1.1.0');
  const pinned = await s.connect({ SWARM_NO_AUTO_UPDATE: '1' })();
  assert.equal(pinned.version, '1.0.0');
  assert.equal(pinned.updateWaiting, undefined);
  s.config({ autoUpdate: false });
  const off = await s.connect()();
  assert.equal(off.version, '1.0.0');
  assert.equal(off.updateWaiting, undefined);
});

test('a development checkout always runs itself, so nothing waits there', async (t) => {
  const s = setup(t);
  fs.mkdirSync(path.join(s.plugin, '.git'));
  s.stage('1.1.0');
  const dev = await s.connect()();
  assert.equal(dev.version, '1.0.0');
  assert.equal(dev.updateWaiting, undefined);
});

test('the tool says what the field means', () => {
  assert.match(TOOLS.find((tool) => tool.name === 'swarm_status').description, /updateWaiting/);
});
