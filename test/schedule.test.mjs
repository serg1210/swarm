import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { scheduleSnippet } from '../src/schedule.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('launchd: defaults, separate arguments, escaped paths, hourly interval', () => {
  const s = scheduleSnippet({ platform: 'darwin', nodePath: '/opt/my node/bin/node', binPath: '/Users/a&b/<x>/swarm.mjs' });
  assert.equal(s.kind, 'launchd');
  assert.match(s.text, /^<\?xml version="1\.0"/);
  assert.match(s.text, /<key>Label<\/key>\s*<string>home\.swarm\.donate<\/string>/);
  assert.match(
    s.text,
    /<array>\s*<string>\/opt\/my node\/bin\/node<\/string>\s*<string>\/Users\/a&amp;b\/&lt;x&gt;\/swarm\.mjs<\/string>\s*<string>run<\/string>\s*<string>--only-if-expiring<\/string>\s*<string>12<\/string>\s*<string>--max-tasks<\/string>\s*<string>1<\/string>\s*<\/array>/,
  );
  assert.match(s.text, /<key>StartInterval<\/key>\s*<integer>3600<\/integer>/);
  assert.doesNotMatch(s.text, /EnvironmentVariables/);
  assert.match(s.text, /<\/plist>\n$/);
  assert.match(s.installHint, /~\/Library\/LaunchAgents\/home\.swarm\.donate\.plist/);
  assert.match(s.installHint, /launchctl load/);
});

test('launchd: custom hours and tasks, PATH carried over', () => {
  const s = scheduleSnippet({ platform: 'darwin', nodePath: '/n', binPath: '/b', hours: 6, maxTasks: 2, envPath: '/usr/bin:/a&b' });
  assert.match(s.text, /<string>--only-if-expiring<\/string>\s*<string>6<\/string>\s*<string>--max-tasks<\/string>\s*<string>2<\/string>/);
  assert.match(s.text, /<key>PATH<\/key>\s*<string>\/usr\/bin:\/a&amp;b<\/string>/);
});

test('cron: one hourly line at minute 17, paths with spaces quoted', () => {
  const s = scheduleSnippet({ platform: 'linux', nodePath: '/usr/bin/node', binPath: "/home/me/my tools/it's/swarm.mjs" });
  assert.equal(s.kind, 'cron');
  assert.equal(s.text.trim().split('\n').length, 1);
  assert.equal(s.text, `17 * * * * /usr/bin/node '/home/me/my tools/it'\\''s/swarm.mjs' run --only-if-expiring 12 --max-tasks 1\n`);
  assert.match(s.installHint, /crontab -e/);
});

test('cron: PATH prefix and % escaped for cron', () => {
  const s = scheduleSnippet({ platform: 'freebsd', nodePath: '/usr/bin/node', binPath: '/x/50%/swarm.mjs', hours: 3, maxTasks: 4, envPath: '/usr/bin:/bin' });
  assert.equal(s.text, `17 * * * * PATH=/usr/bin:/bin /usr/bin/node /x/50\\%/swarm.mjs run --only-if-expiring 3 --max-tasks 4\n`);
});

test('bad numbers are refused', () => {
  assert.throws(() => scheduleSnippet({ platform: 'linux', nodePath: '/n', binPath: '/b', hours: 'soon' }), /--hours/);
  assert.throws(() => scheduleSnippet({ platform: 'linux', nodePath: '/n', binPath: '/b', maxTasks: 0 }), /--max-tasks/);
});

test('swarm schedule prints the snippet and the hint, and is in the help', () => {
  const res = spawnSync(process.execPath, [path.join(root, 'bin', 'swarm.mjs'), 'schedule', '--hours', '8', '--max-tasks', '2'], { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1', SWARM_NO_AUTO_UPDATE: '1' } });
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /only-if-expiring/);
  assert.match(res.stdout, process.platform === 'darwin' ? /launchctl load/ : /crontab -e/);
  assert.match(res.stdout, /bin\/swarm\.mjs/);
  assert.match(res.stdout, /--max-tasks/);
  const help = spawnSync(process.execPath, [path.join(root, 'bin', 'swarm.mjs'), 'help'], { encoding: 'utf8' });
  assert.match(help.stdout, /swarm schedule/);
});

// The plugin ships the launcher as cli/swarm.mjs, with no bin/ beside it. A timer must point at a
// launcher that exists: the one that ran, or the staged release's when that is what ran.
test('swarm schedule names the launcher that ran, in the plugin layout and from a staged release', () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-schedule-')));
  try {
    const name = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).name;
    const layout = (dir, version) => {
      fs.mkdirSync(path.join(dir, 'cli'), { recursive: true });
      fs.copyFileSync(path.join(root, 'bin', 'swarm.mjs'), path.join(dir, 'cli', 'swarm.mjs'));
      fs.symlinkSync(path.join(root, 'src'), path.join(dir, 'src'), 'dir');
      fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name, version, type: 'module' }));
      return path.join(dir, 'cli', 'swarm.mjs');
    };
    const installed = layout(path.join(tmp, 'plugin'), '0.0.1');
    const printed = (home) => {
      const env = { ...process.env, NO_COLOR: '1', SWARM_HOME: path.join(tmp, home) };
      for (const key of ['SWARM_NO_AUTO_UPDATE', 'SWARM_RUNNING_RELEASE', 'SWARM_RELEASE_DIR', 'SWARM_BUNDLED_VERSION']) delete env[key];
      const res = spawnSync(process.execPath, [installed, 'schedule'], { encoding: 'utf8', env });
      assert.equal(res.status, 0, res.stderr);
      const launcher = res.stdout.match(/[^\s<>']*swarm\.mjs/)?.[0];
      assert.ok(launcher && fs.existsSync(launcher), `the timer points at a launcher that exists: ${launcher}`);
      return launcher;
    };
    assert.equal(printed('home-empty'), installed);
    const release = path.join(tmp, 'home-staged', 'releases', '99.0.0');
    const staged = layout(release, '99.0.0');
    fs.writeFileSync(path.join(release, 'release.json'), JSON.stringify({ version: '99.0.0' }));
    assert.equal(printed('home-staged'), staged);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
