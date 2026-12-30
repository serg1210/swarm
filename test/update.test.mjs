import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { compareVersions, stageRelease, newestRelease, pickEntry, skillUpdate, SNAPSHOT_DIR } from '../src/update.mjs';
import { handle } from '../src/mcp.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), `swarm-upd-${p}-`));
const write = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};

/** A mirror of Swarm's repository whose released CLI prints who it is. */
function mirror(version, { name = 'swarm-at-home' } = {}) {
  const dir = tmp('mirror');
  const snap = path.join(dir, SNAPSHOT_DIR);
  write(path.join(snap, 'package.json'), JSON.stringify({ name, version }));
  write(path.join(snap, 'cli', 'swarm.mjs'), '// launcher\n');
  write(path.join(snap, 'src', 'cli.mjs'), `export async function main(argv) { process.stdout.write('release ${version} bundled ' + process.env.SWARM_BUNDLED_VERSION + ' ' + argv.join(' ')); }\n`);
  write(path.join(dir, 'plugin', 'skills', 'swarm', 'SKILL.md'), `skill ${version}\n`);
  return dir;
}

/** An installed plugin: the real launcher and updater, a stand-in CLI. */
function installed(version) {
  const dir = tmp('plugin');
  fs.mkdirSync(path.join(dir, 'cli'), { recursive: true });
  fs.copyFileSync(path.join(root, 'bin', 'swarm.mjs'), path.join(dir, 'cli', 'swarm.mjs'));
  write(path.join(dir, 'src', 'update.mjs'), fs.readFileSync(path.join(root, 'src', 'update.mjs'), 'utf8'));
  write(path.join(dir, 'src', 'cli.mjs'), `export async function main() { process.stdout.write('installed ${version}'); }\n`);
  write(path.join(dir, 'package.json'), JSON.stringify({ name: 'swarm-at-home', version }));
  return dir;
}

test('versions compare numerically', () => {
  assert.equal(compareVersions('0.4.10', '0.4.9'), 1);
  assert.equal(compareVersions('0.4.1', '0.4.1'), 0);
  assert.equal(compareVersions('0.3.5', '0.4.0'), -1);
  assert.equal(compareVersions('1.0', '1.0.0'), 0);
});

test('a newer release in the mirror is staged once; older, equal or foreign ones are not', () => {
  const home = tmp('home');
  const staged = stageRelease(mirror('0.5.0'), { current: '0.4.1', home, commit: 'abc' });
  assert.equal(staged.version, '0.5.0');
  assert.equal(fs.readFileSync(path.join(staged.dir, 'SKILL.md'), 'utf8'), 'skill 0.5.0\n');
  assert.equal(JSON.parse(fs.readFileSync(path.join(staged.dir, 'release.json'), 'utf8')).commit, 'abc');
  assert.equal(stageRelease(mirror('0.5.0'), { current: '0.4.1', home }), null, 'already staged');
  assert.equal(stageRelease(mirror('0.4.1'), { current: '0.4.1', home }), null);
  assert.equal(stageRelease(mirror('0.3.9'), { current: '0.4.1', home }), null);
  assert.equal(stageRelease(mirror('9.0.0', { name: 'something-else' }), { current: '0.4.1', home }), null);
  assert.equal(stageRelease(tmp('empty'), { current: '0.4.1', home }), null);
  assert.deepEqual(fs.readdirSync(path.join(home, 'releases')).sort(), ['0.5.0']);
});

test('the newest complete release wins', () => {
  const home = tmp('home');
  stageRelease(mirror('0.5.0'), { current: '0.0.1', home });
  stageRelease(mirror('0.6.0'), { current: '0.0.1', home });
  fs.mkdirSync(path.join(home, 'releases', '0.9.0'));
  assert.equal(newestRelease({ current: '0.4.1', home }).version, '0.6.0', 'an incomplete directory is ignored');
  assert.equal(newestRelease({ current: '0.6.0', home }), null);
  assert.equal(newestRelease({ current: '0.4.1', home: tmp('none') }), null);
});

test('the launcher runs the newest staged release, unless told not to', () => {
  const home = tmp('home');
  const plugin = installed('0.4.1');
  const run = (env = {}) => spawnSync(process.execPath, [path.join(plugin, 'cli', 'swarm.mjs'), 'version', '--x'], { encoding: 'utf8', env: { ...process.env, SWARM_HOME: home, SWARM_NO_AUTO_UPDATE: '', SWARM_RUNNING_RELEASE: '', ...env } }).stdout;
  assert.equal(run(), 'installed 0.4.1', 'nothing staged yet');
  stageRelease(mirror('0.5.0'), { current: '0.4.1', home });
  assert.equal(run(), 'release 0.5.0 bundled 0.4.1 version --x');
  assert.equal(run({ SWARM_NO_AUTO_UPDATE: '1' }), 'installed 0.4.1');
  write(path.join(home, 'config.json'), JSON.stringify({ autoUpdate: false }));
  assert.equal(run(), 'installed 0.4.1', 'config can turn it off');
  fs.rmSync(path.join(home, 'config.json'));
  fs.mkdirSync(path.join(plugin, '.git'));
  assert.equal(run(), 'installed 0.4.1', 'a development checkout runs itself');
});

test('pickEntry and the skill text that comes with a release', () => {
  const home = tmp('home');
  const plugin = installed('0.4.1');
  assert.equal(pickEntry({ root: plugin, env: {}, home }).launcher, null);
  const staged = stageRelease(mirror('0.5.0'), { current: '0.4.1', home });
  const pick = pickEntry({ root: plugin, env: {}, home });
  assert.equal(pick.version, '0.5.0');
  assert.equal(pick.bundled, '0.4.1');
  assert.equal(pick.launcher, path.join(staged.dir, 'cli', 'swarm.mjs'));
  assert.equal(pickEntry({ root: plugin, env: { SWARM_RUNNING_RELEASE: '0.5.0' }, home }).launcher, null, 'a release does not hop again');
  assert.equal(skillUpdate({}), null);
  assert.deepEqual(skillUpdate({ SWARM_RUNNING_RELEASE: '0.5.0', SWARM_BUNDLED_VERSION: '0.4.1', SWARM_RELEASE_DIR: staged.dir }), { version: '0.5.0', installed: '0.4.1', text: 'skill 0.5.0\n' });
});

test('a version question or an update request never leads to a run', async () => {
  const skill = fs.readFileSync(path.join(root, 'plugin', 'skills', 'swarm', 'SKILL.md'), 'utf8');
  assert.match(skill.split('\n---\n')[0], /asks which Swarm version runs or to update Swarm/, 'the skill loads for these requests');
  const headings = [...skill.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
  const at = headings.indexOf('First: is this about the version or an update?');
  assert.ok(at >= 0 && at < headings.indexOf('First: is Swarm set up?') && at < headings.indexOf('Start a run'), 'decided before anything that leads to a run');
  const section = skill.split(`## ${headings[at]}\n`)[1].split('\n## ')[0].replace(/\s+/g, ' ');
  for (const asked of ['Which version is this?', 'update it', 'update the app now', 'turn on auto-update']) assert.ok(section.includes(`"${asked}"`), asked);
  assert.match(section, /never a request for a run\. Answer as below and end the turn there: no briefing, claim, donation, boost, review, maintenance/);
  assert.match(section, /A run starts only when the user also asks for one, or on a scheduled run\./);
  assert.match(section, /Say it was updated only if a number you read changed/);
  assert.match(section, /Never publish or share the plugin to an organization/);
  assert.deepEqual([...new Set(section.match(/\bswarm_\w+/g))], ['swarm_status'], 'the only tool it names reads');
  assert.deepEqual([...new Set(section.match(/\bSWARM \w+/g))], ['SWARM version'], 'the only command it names reads');

  const { result } = await handle({ id: 1, method: 'initialize', params: {} });
  const rule = result.instructions.indexOf('is never a request for a run. The only Swarm tool to call is swarm_status, without probe_quota');
  assert.ok(rule >= 0 && rule < result.instructions.indexOf('swarm_donate'), 'a host that reads only the connector gets the rule first');
  assert.match(result.instructions.slice(rule), /start no run unless the user also asks for one\./);
});
