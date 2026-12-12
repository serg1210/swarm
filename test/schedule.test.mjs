import test from 'node:test';
import assert from 'node:assert/strict';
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
  const res = spawnSync(process.execPath, [path.join(root, 'bin', 'swarm.mjs'), 'schedule', '--hours', '8', '--max-tasks', '2'], { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } });
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /only-if-expiring/);
  assert.match(res.stdout, process.platform === 'darwin' ? /launchctl load/ : /crontab -e/);
  assert.match(res.stdout, /bin\/swarm\.mjs/);
  assert.match(res.stdout, /--max-tasks/);
  const help = spawnSync(process.execPath, [path.join(root, 'bin', 'swarm.mjs'), 'help'], { encoding: 'utf8' });
  assert.match(help.stdout, /swarm schedule/);
});
