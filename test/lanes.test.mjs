// Several workers on one machine: the plan that decides what may run side by side, and the lanes
// that keep each worker's session and clone apart while they sign as one worker.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pathsOverlap, sharedPath, sameFile, planLanes, unfinishedLanes, laneHolds, holdTask, bindHold, dropHold, DEFAULT_LANES, MAX_LANES, MAX_WAITING } from '../src/lanes.mjs';
import { inTurn, slotHolder } from '../src/util.mjs';

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'swarm.mjs');
const SRC = (name) => JSON.stringify(pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', name)).href);
/** A module script in its own process: what another lane's process would do at the same moment. */
const script = (code, env) => new Promise((resolve) => {
  const child = spawn(process.execPath, ['--input-type=module', '-e', code], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = '', stderr = '';
  child.stdout.on('data', (d) => (stdout += d));
  child.stderr.on('data', (d) => (stderr += d));
  child.on('close', (code) => resolve({ code, stdout, stderr }));
});
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-lanes-')));
const remote = path.join(tmp, 'remote.git');
const GIT_ENV = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid', GIT_CONFIG_GLOBAL: '/dev/null' };
const nested = Boolean(process.env.SWARM_SANDBOX) || (process.platform !== 'darwin' && process.env.SWARM_TEST_SANDBOX !== 'auto');
const SANDBOX = nested ? ['--unsafe-no-sandbox'] : [];

function sh(cmd, args, cwd) {
  const r = spawnSync(cmd, args, { cwd, env: { ...process.env, ...GIT_ENV }, encoding: 'utf8' });
  assert.equal(r.status, 0, `${cmd} ${args.join(' ')}\n${r.stderr}`);
  return r.stdout;
}
const write = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
// A cloud session is the plainest host with no agent CLI: the VM is the sandbox.
const envOf = (home, lane, extra = {}) => {
  const env = { ...process.env, ...GIT_ENV, NO_COLOR: '1', SWARM_HOME: path.join(tmp, home), CLAUDE_CODE_REMOTE: 'true', SWARM_HANDLE: home, ...extra };
  delete env.SWARM_LANE;
  delete env.SWARM_IDENTITY;
  if (lane) env.SWARM_LANE = lane;
  return env;
};
const parse = (r) => ({ code: r.status ?? r.code, json: r.stdout.trim().startsWith('{') || r.stdout.trim().startsWith('[') ? JSON.parse(r.stdout) : null, out: r.stdout + r.stderr });
const swarm = (home, lane, args, extra) => parse(spawnSync(process.execPath, [BIN, ...args], { env: envOf(home, lane, extra), encoding: 'utf8' }));
/** The same, without waiting: two of these overlap in time, as two workers do. */
const swarmAsync = (home, lane, args) => new Promise((resolve) => {
  const child = spawn(process.execPath, [BIN, ...args], { env: envOf(home, lane), stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = '', stderr = '';
  child.stdout.on('data', (d) => (stdout += d));
  child.stderr.on('data', (d) => (stderr += d));
  child.on('close', (code) => resolve(parse({ code, stdout, stderr })));
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const branches = () => sh('git', ['for-each-ref', '--format=%(refname)', 'refs/heads/swarm'], remote).split('\n').filter(Boolean);

test.before(() => {
  const seed = path.join(tmp, 'seed');
  write(path.join(seed, '.swarm/projects/demo/project.json'), JSON.stringify({ name: 'Demo', paths: ['src/**', 'site/**'], protect: ['check.mjs'], verify: [{ name: 'check', run: 'node check.mjs' }], review: { quorum: 1 } }));
  const task = (id, paths) => write(path.join(seed, `.swarm/projects/demo/tasks/${id}.md`), `---\ntitle: Add module ${id}\nsize: S\n${paths ? `paths: ${JSON.stringify(paths)}\n` : ''}---\nCreate src/${id}.mjs exporting a function.\n`);
  task('a', ['src/a.mjs']);
  task('b', ['src/b.mjs']);
  task('c', ['src/c.mjs', 'site/index.html']);
  task('d', ['src/d.mjs', 'site/index.html']);
  task('e'); // names no files of its own: it may write anywhere the project allows
  task('f', ['src/f.mjs']);
  task('g', ['src/g.mjs']);
  write(path.join(seed, 'check.mjs'), "import fs from 'node:fs';\nfor (const f of fs.readdirSync('src')) { const m = await import('./src/' + f); if (typeof Object.values(m)[0] !== 'function') process.exit(1); }\n");
  write(path.join(seed, 'src/index.mjs'), 'export const main = () => 1;\n');
  write(path.join(seed, 'site/index.html'), '<!doctype html>\n');
  sh('git', ['init', '-q', '-b', 'main'], seed);
  sh('git', ['add', '-A'], seed);
  sh('git', ['commit', '-q', '-m', 'seed'], seed);
  sh('git', ['init', '-q', '--bare', '-b', 'main', remote], tmp);
  sh('git', ['push', '-q', remote, 'main'], seed);
});

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const row = (id, paths, project = { id: 'demo' }) => ({ project, task: { ref: `demo/${id}`, title: `Task ${id}`, size: 'S', paths } });

test('two patterns overlap when one file could match both', () => {
  assert.equal(pathsOverlap('src/a.mjs', 'src/a.mjs'), true);
  assert.equal(pathsOverlap('src/a.mjs', 'src/b.mjs'), false);
  assert.equal(pathsOverlap('src/a.mjs', 'src/**'), true);
  assert.equal(pathsOverlap('src/**', 'src/a.mjs'), true);
  assert.equal(pathsOverlap('test/a.test.mjs', 'src/**'), false);
  // Two patterns: only where they could lead to the same folder.
  assert.equal(pathsOverlap('src/**', 'test/**'), false);
  assert.equal(pathsOverlap('src/**', 'src/board/*.mjs'), true);
  assert.equal(pathsOverlap('test/a-*.test.mjs', 'test/b-*.test.mjs'), false);
  assert.equal(sharedPath({ paths: ['src/c.mjs', 'site/index.html'] }, { paths: ['src/d.mjs', 'site/index.html'] }), 'site/index.html');
  assert.equal(sharedPath({ paths: ['src/**'] }, { paths: ['src/d.mjs'] }), 'src/d.mjs'); // the file is named, not the pattern
  assert.equal(sharedPath({ paths: ['src/a.mjs'] }, { paths: ['src/b.mjs'] }), null);
  // Against work in flight only a file both name outright counts.
  assert.equal(sameFile({ paths: ['src/a.mjs'] }, { paths: ['src/**'] }), null);
  assert.equal(sameFile({ paths: ['src/a.mjs', 'site/index.html'] }, { paths: ['site/index.html'] }), 'site/index.html');
});

test('a wave holds only tasks that cannot change the same file', () => {
  const rows = [row('a', ['src/a.mjs']), row('c', ['src/c.mjs', 'site/index.html']), row('d', ['src/d.mjs', 'site/index.html']), row('b', ['src/b.mjs'])];
  const plan = planLanes(rows);
  assert.deepEqual(plan.lanes.map((l) => [l.lane, l.task]), [['w1', 'demo/a'], ['w2', 'demo/c'], ['w3', 'demo/b']]);
  assert.deepEqual(plan.later, [{ task: 'demo/d', title: 'Task d', reason: 'changes site/index.html, like demo/c in this wave' }]);
  assert.equal(plan.reason, null);
  assert.deepEqual(plan.lanes[1].paths, ['src/c.mjs', 'site/index.html']);

  // A task that names no files of its own could write anywhere: nothing runs beside it.
  const broad = planLanes([row('e', ['src/**', 'site/**']), row('a', ['src/a.mjs']), row('b', ['src/b.mjs'])]);
  assert.deepEqual(broad.lanes.map((l) => l.task), ['demo/e']);
  assert.match(broad.later[0].reason, /^changes src\/a\.mjs, like demo\/e in this wave$/);
});

test('a wave is four wide unless asked, six at most, and follows the pick it is given', () => {
  const many = Array.from({ length: 9 }, (_, i) => row(`t${i}`, [`src/t${i}.mjs`]));
  assert.equal(planLanes(many).lanes.length, DEFAULT_LANES);
  assert.equal(planLanes(many, { width: 2 }).lanes.length, 2);
  assert.equal(planLanes(many, { width: 50 }).lanes.length, MAX_LANES);
  assert.equal(planLanes(many, { width: 'x' }).lanes.length, DEFAULT_LANES);
  assert.equal(planLanes(many, { width: 0 }).lanes.length, DEFAULT_LANES);
  const last = planLanes(many, { width: 2, draw: (pool) => pool.at(-1) });
  assert.deepEqual(last.lanes.map((l) => l.task), ['demo/t8', 'demo/t7']);
  assert.ok(last.later.every((l) => l.reason === 'next wave'));
  assert.equal(last.lanes.length + last.later.length, many.length); // every open task is accounted for
});

test('no wave starts into a full review queue, and a part-full one narrows it', () => {
  const many = Array.from({ length: 6 }, (_, i) => row(`t${i}`, [`src/t${i}.mjs`]));
  const full = planLanes(many, { waiting: MAX_WAITING });
  assert.deepEqual(full.lanes, []);
  assert.match(full.reason, /^10 submissions already wait for review in this project\. Starting more would not ship anything sooner: review and merge first\.$/);
  assert.ok(full.later.every((l) => l.reason === 'the review queue is full'));
  assert.equal(planLanes(many, { waiting: MAX_WAITING - 2, width: 6 }).lanes.length, 2);
  assert.equal(planLanes([], {}).reason, 'No open tasks right now.');
});

test('work in flight holds back a task that names the same file, and the project limit counts', () => {
  const inFlight = [row('c', ['src/c.mjs', 'site/index.html']), row('wide', ['src/**'])];
  const plan = planLanes([row('d', ['src/d.mjs', 'site/index.html']), row('a', ['src/a.mjs'])], { inFlight });
  assert.deepEqual(plan.lanes.map((l) => l.task), ['demo/a']); // src/** in flight stops nothing
  assert.deepEqual(plan.later.map((l) => l.reason), ['changes site/index.html, like demo/c, which is not merged yet']);
  const stuck = planLanes([row('d', ['site/index.html'])], { inFlight });
  assert.equal(stuck.reason, 'No open task can start beside the work already in flight.');

  // limits.claimsPerWorker: the plan never asks for more claims than the project lets one worker hold.
  const three = [row('a', ['src/a.mjs']), row('b', ['src/b.mjs']), row('x', ['src/x.mjs'])];
  const capped = planLanes(three, { room: () => 2 });
  assert.deepEqual(capped.lanes.map((l) => l.task), ['demo/a', 'demo/b']);
  assert.equal(capped.later[0].reason, 'the project limits how many tasks one worker holds at once');
  assert.equal(planLanes(three, { room: () => 0 }).reason, 'This worker already holds as many tasks as the project allows at once.');
});

test('a lane that still holds a session keeps its place and its name', () => {
  const rows = [row('a', ['src/a.mjs']), row('b', ['src/b.mjs']), row('x', ['src/x.mjs'])];
  const plan = planLanes(rows, { width: 2, resuming: [{ lane: 'w1', task: 'demo/a', session: 's-1' }] });
  assert.deepEqual(plan.lanes, [
    { lane: 'w1', task: 'demo/a', session: 's-1', resume: true },
    { lane: 'w2', task: 'demo/b', title: 'Task b', size: 'S', paths: ['src/b.mjs'] },
  ]);
  assert.deepEqual(plan.later.map((l) => l.task), ['demo/x']);
});

test('swarm lanes plans without claiming, and never puts two tasks on one file in a wave', () => {
  const before = branches();
  const plan = swarm('planner', null, ['lanes', '--repo', remote, '--json']);
  assert.equal(plan.code, 0, plan.out);
  const { lanes, later, waiting, limits } = plan.json;
  assert.equal(waiting, 0);
  assert.deepEqual(limits, { lanes: 6, default: 4, waiting: 10 });
  assert.ok(lanes.length >= 1 && lanes.length <= DEFAULT_LANES, plan.out);
  assert.deepEqual([...lanes.map((l) => l.task), ...later.map((l) => l.task)].sort(), ['demo/a', 'demo/b', 'demo/c', 'demo/d', 'demo/e', 'demo/f', 'demo/g']);
  for (const one of lanes) for (const other of lanes) if (one !== other) assert.equal(sharedPath(one, other), null, `${one.task} and ${other.task} share a file`);
  assert.ok(later.every((l) => l.reason));
  assert.deepEqual(lanes.map((l) => l.lane), lanes.map((_, i) => `w${i + 1}`));
  // A plan is a preview: nothing was claimed and no lane exists yet.
  assert.deepEqual(branches(), before);
  assert.equal(fs.existsSync(path.join(tmp, 'planner', 'lanes')), false);
  const text = swarm('planner', null, ['lanes', '--repo', remote, '--width', '1']);
  assert.match(text.out, /w1 +demo\/[a-g]/);
  assert.match(text.out, /Start each lane with SWARM_LANE=<lane>/);
});

test('two lanes work at the same time as one worker, each in its own session and clone', async () => {
  // No key exists yet: both lanes start at the same moment and must end up signing with one.
  const [one, two] = await Promise.all([
    swarmAsync('team', 'w1', ['task', 'begin', '--repo', remote, '--task', 'demo/a', '--agent', 'claude']),
    swarmAsync('team', 'w2', ['task', 'begin', '--repo', remote, '--task', 'demo/b', '--agent', 'claude']),
  ]);
  assert.equal(one.json?.task, 'demo/a', one.out);
  assert.equal(two.json?.task, 'demo/b', two.out);
  assert.notEqual(one.json.session, two.json.session);
  const home = path.join(tmp, 'team');
  assert.ok(one.json.workDir.startsWith(path.join(home, 'lanes', 'w1') + path.sep), one.json.workDir);
  assert.ok(two.json.workDir.startsWith(path.join(home, 'lanes', 'w2') + path.sep), two.json.workDir);
  // The key is the worker's: one file, outside every lane.
  assert.ok(fs.existsSync(path.join(home, 'identity.json')));
  for (const lane of ['w1', 'w2']) assert.equal(fs.existsSync(path.join(home, 'lanes', lane, 'identity.json')), false);

  // Each lane sees its own session only, and the shared directory sees none.
  assert.equal(swarm('team', 'w1', ['task', 'status']).json.unfinishedSession, one.json.session);
  assert.equal(swarm('team', 'w2', ['task', 'status']).json.unfinishedSession, two.json.session);
  assert.equal(swarm('team', null, ['task', 'status']).json.unfinishedSession, null);
  // The session's own instructions name its lane, and a command that forgets the lane is told which one.
  assert.match(one.json.instructions, /This session belongs to lane w1.*Set SWARM_LANE=w1 on every Swarm CLI command for it/);
  const lost = swarm('team', null, ['task', 'pulse', '--session', one.json.session]);
  assert.equal(lost.code, 1);
  assert.match(lost.out, new RegExp(`Session "${one.json.session}" belongs to lane w1\\. Run this command with SWARM_LANE=w1\\.`));
  assert.match(swarm('team', 'w2', ['task', 'pulse', '--session', one.json.session]).out, /belongs to lane w1/);
  // A lane given another task is told about the one it holds, so the plan names such lanes first.
  const again = swarm('team', 'w1', ['task', 'begin', '--repo', remote, '--task', 'demo/c', '--agent', 'claude']);
  assert.equal(again.json.session, null);
  assert.equal(again.json.unfinished.task, 'demo/a');
  assert.deepEqual(unfinishedLanes({ root: home }), [{ lane: 'w1', task: 'demo/a', session: one.json.session, repo: remote }, { lane: 'w2', task: 'demo/b', session: two.json.session, repo: remote }]);
  const plan = swarm('team', null, ['lanes', '--repo', remote, '--json']).json;
  assert.deepEqual(plan.lanes.slice(0, 2), [
    { lane: 'w1', task: 'demo/a', session: one.json.session, resume: true },
    { lane: 'w2', task: 'demo/b', session: two.json.session, resume: true },
  ]);
  assert.ok(plan.lanes.slice(2).every((l) => !['demo/a', 'demo/b'].includes(l.task) && ['w3', 'w4'].includes(l.lane)), JSON.stringify(plan.lanes));

  fs.writeFileSync(path.join(one.json.workDir, 'src/a.mjs'), 'export const a = () => 1;\n');
  fs.writeFileSync(path.join(two.json.workDir, 'src/b.mjs'), 'export const b = () => 2;\n');
  const [doneOne, doneTwo] = await Promise.all([
    swarmAsync('team', 'w1', ['task', 'finish', '--session', one.json.session, '--summary', 'Added src/a.mjs.']),
    swarmAsync('team', 'w2', ['task', 'finish', '--session', two.json.session, '--summary', 'Added src/b.mjs.']),
  ]);
  assert.equal(doneOne.json?.ok, true, doneOne.out);
  assert.equal(doneTwo.json?.ok, true, doneTwo.out);

  // Two submissions, one signer, one history.
  const signer = (id) => {
    const [branch] = branches().filter((r) => r.includes(`/${id}/`));
    const file = sh('git', ['diff', '--name-only', `${branch}~1`, branch], remote).trim();
    return JSON.parse(sh('git', ['show', `${branch}:${file}`], remote)).signer.id;
  };
  assert.equal(signer('a'), signer('b'));
  const history = fs.readFileSync(path.join(home, 'history.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(history.filter((h) => h.status === 'submitted').map((h) => h.task).sort(), ['demo/a', 'demo/b']);
  assert.equal(fs.existsSync(path.join(home, 'lanes', 'w1', 'history.jsonl')), false);
  assert.deepEqual(unfinishedLanes({ root: home }), []);

  // Both are in review now: the next plan counts them and offers neither again.
  const next = swarm('team', null, ['lanes', '--repo', remote, '--json']).json;
  assert.equal(next.waiting, 2);
  assert.ok(next.lanes.every((l) => !['demo/a', 'demo/b'].includes(l.task)));
});

test('turns go in order of arrival, as many at once as there are slots, and a dead holder gives its up', async () => {
  const root = path.join(tmp, 'turns');
  const dir = path.join(root, 'lanes', '.turns', 'one');
  const order = [];
  let running = 0, most = 0;
  const job = (name, slots, i, ms) => inTurn(name, async () => {
    order.push(i);
    most = Math.max(most, ++running);
    await sleep(ms);
    running--;
    return i;
  }, { root, slots, pollMs: 5 });
  assert.deepEqual(await Promise.all([job('one', 1, 0, 40), job('one', 1, 1, 5), job('one', 1, 2, 5), job('one', 1, 3, 5)]), [0, 1, 2, 3]);
  assert.deepEqual(order, [0, 1, 2, 3]);
  assert.equal(most, 1);
  most = 0;
  await Promise.all([0, 1, 2, 3, 4, 5].map((i) => job('two', 2, i, 30)));
  assert.equal(most, 2);

  // A failure gives the turn back, and so does a holder whose process is gone.
  await assert.rejects(inTurn('one', async () => { throw new Error('boom'); }, { root }), /boom/);
  assert.deepEqual(fs.readdirSync(dir), []);
  fs.writeFileSync(path.join(dir, 'slot0'), String(spawnSync(process.execPath, ['-e', '']).pid));
  fs.writeFileSync(path.join(dir, `${String(Date.now() - 5000).padStart(14, '0')}-${spawnSync(process.execPath, ['-e', '']).pid}-000000.wait`), '');
  assert.equal(await inTurn('one', async () => 'ran', { root, pollMs: 5 }), 'ran');
  assert.deepEqual(fs.readdirSync(dir), []);

  // A throttle, not a guard: behind a holder that never lets go, the work still runs in the end.
  fs.writeFileSync(path.join(dir, 'slot0'), String(process.pid));
  let told = 0;
  assert.equal(await inTurn('one', async () => 'late', { root, pollMs: 5, giveUpMs: 80, onWait: () => told++ }), 'late');
  assert.equal(told, 1);
  assert.deepEqual(fs.readdirSync(dir), ['slot0']); // the holder's own slot is left alone
});

test('lanes take turns at the remote and at verification, and say so while they wait', async () => {
  const turns = (name) => path.join(tmp, 'queue', 'lanes', '.turns', name);
  // Every slot a machine of any size would have, held by a live process: this test.
  const slots = Array.from({ length: 32 }, (_, n) => `slot${n}`);
  const hold = (name) => {
    fs.mkdirSync(turns(name), { recursive: true });
    for (const slot of slots) fs.writeFileSync(path.join(turns(name), slot), String(process.pid));
  };
  const release = (name) => slots.forEach((slot) => fs.rmSync(path.join(turns(name), slot)));
  const queued = async (name, child) => {
    let settled = false;
    child.then(() => (settled = true));
    for (let i = 0; i < 400 && !fs.readdirSync(turns(name)).some((f) => f.endsWith('.wait')); i++) await sleep(25);
    await sleep(500);
    return !settled && fs.readdirSync(turns(name)).some((f) => f.endsWith('.wait'));
  };

  // Another lane is talking to the remote: this lane's first fetch waits for it.
  hold('git');
  const begin = swarmAsync('queue', 'w1', ['task', 'begin', '--repo', remote, '--task', 'demo/f', '--agent', 'claude']);
  assert.equal(await queued('git', begin), true);
  release('git');
  const begun = await begin;
  assert.equal(begun.json?.task, 'demo/f', begun.out);

  // Another lane is running its checks: this lane's checks wait, and its log says why nothing moves.
  fs.writeFileSync(path.join(begun.json.workDir, 'src/f.mjs'), 'export const f = () => 6;\n');
  hold('verify');
  const finish = swarmAsync('queue', 'w1', ['task', 'finish', '--session', begun.json.session, '--summary', 'Added src/f.mjs.']);
  assert.equal(await queued('verify', finish), true);
  release('verify');
  const done = await finish;
  assert.equal(done.json?.ok, true, done.out);
  assert.match(done.out, /Waiting for another lane to finish its checks: lanes on one machine verify in turn/);
  for (const name of ['git', 'verify']) assert.deepEqual(fs.readdirSync(turns(name)), []);

  // Outside a lane nothing waits: a held slot is not even looked at.
  hold('git');
  assert.equal(swarm('queue', null, ['tasks', '--repo', remote, '--json']).code, 0);
  release('git');
});

test('work a lane had to keep is submitted by the next run outside the lanes', () => {
  const home = path.join(tmp, 'kept');
  const box = () => (fs.existsSync(path.join(home, 'lanes', 'w1', 'outbox')) ? fs.readdirSync(path.join(home, 'lanes', 'w1', 'outbox')) : []);
  const begun = swarm('kept', 'w1', ['task', 'begin', '--repo', remote, '--task', 'demo/g', '--agent', 'claude']);
  assert.equal(begun.json?.task, 'demo/g', begun.out);
  fs.writeFileSync(path.join(begun.json.workDir, 'src/g.mjs'), 'export const g = () => 7;\n');

  // The project takes no submissions for a while: the verified change stays in the lane.
  const hook = path.join(remote, 'hooks', 'pre-receive');
  write(hook, '#!/bin/sh\nwhile read old new ref; do case "$ref" in refs/heads/swarm/*) echo "down for maintenance" >&2; exit 1;; esac; done\n');
  fs.chmodSync(hook, 0o755);
  try {
    const finished = swarm('kept', 'w1', ['task', 'finish', '--session', begun.json.session, '--summary', 'Added src/g.mjs.']);
    assert.equal(finished.json?.held, true, finished.out);
    assert.equal(box().length, 1);
    assert.equal(fs.existsSync(path.join(home, 'outbox')), false);
  } finally {
    fs.rmSync(hook);
  }

  // The project is back, but a lane does not send held work, its own included: it only writes.
  const inLane = spawnSync(process.execPath, ['--input-type=module', '-e', `
    const { flushOutbox } = await import(${SRC('outbox.mjs')});
    const { loadIdentity } = await import(${SRC('identity.mjs')});
    console.log(JSON.stringify(await flushOutbox({ identity: loadIdentity() })));`], { env: envOf('kept', 'w1'), encoding: 'utf8' });
  assert.deepEqual(JSON.parse(inLane.stdout || 'null'), { submitted: [], waiting: 1, dropped: 0 }, inLane.stderr);
  assert.equal(box().length, 1);
  assert.equal(branches().filter((r) => r.includes('/g/')).length, 0);

  // That lane may never run again. The worker's ordinary run finds the work and sends it.
  const next = swarm('kept', null, ['task', 'begin', '--repo', remote, '--task', 'demo/g', '--agent', 'claude']);
  assert.deepEqual(next.json?.earlierWorkSubmitted?.map((x) => x.task), ['demo/g'], next.out);
  assert.equal(box().length, 0);
  assert.equal(fs.existsSync(begun.json.workDir), false);
  assert.equal(branches().filter((r) => r.includes('/g/')).length, 1);
  if (next.json.session) swarm('kept', null, ['task', 'abandon', '--session', next.json.session, '--reason', 'test']);
});

test('a lane takes a usable name and only writes', () => {
  const bad = swarm('guard', 'Not A Lane', ['task', 'status']);
  assert.equal(bad.code, 1);
  assert.match(bad.out, /SWARM_LANE must be a short name of lowercase letters, digits and dashes, such as w1\./);
  assert.equal(fs.existsSync(path.join(tmp, 'guard')), false); // refused before anything was written
  for (const command of ['tasks', 'lanes', 'maintain', 'review', 'choose', 'doctor']) {
    const r = swarm('guard', 'w1', [command, '--repo', remote]);
    assert.equal(r.code, 1, command);
    assert.match(r.out, new RegExp(`A lane only writes: SWARM_LANE works with \`swarm task\`\\. Run \`swarm ${command}\` without it\\.`));
  }
  assert.equal(swarm('guard', 'w1', ['--help']).code, 0);
  assert.equal(swarm('guard', 'w1', ['task', 'status']).json.unfinishedSession, null);

  const before = branches();
  // A lane is given its task. Left to pick, two lanes could take one task, or two on one file.
  for (const args of [['task', 'begin', '--repo', remote, '--agent', 'claude'], ['task', 'begin', '--repo', remote, '--project', 'demo']]) {
    const r = swarm('guard', 'w1', args);
    assert.equal(r.code, 1, args.join(' '));
    assert.match(r.out, /A lane is given its task: add --task <project\/task>, as `swarm lanes` lists it\./);
  }
  // A leftover run checks the reserve once, for one task: lanes would each pass on one reading.
  for (const args of [['run', '--repo', remote, '--task', 'demo/a'], ['run', '--repo', remote, '--runner', 'mock', '--force']]) {
    const r = swarm('guard', 'w1', args);
    assert.equal(r.code, 1, args.join(' '));
    assert.match(r.out, /A leftover run does one task at a time: it checks your reserve once, for one task\. Run it without SWARM_LANE\. For several side by side, name an amount: `swarm boost --lanes <n>`\./);
  }
  assert.deepEqual(branches(), before, 'nothing was claimed or submitted');
  assert.equal(fs.existsSync(path.join(tmp, 'guard', 'lanes')), false, 'and no lane was made');
});

test('a lane of a boost does its task and leaves reviewing to the run outside the lanes', () => {
  const mocked = (home, lane, args, mock) => swarm(home, lane, [...args, '--repo', remote, '--runner', 'mock', ...SANDBOX], { SWARM_MOCK_CMD: mock });
  const made = mocked('alice', null, ['run', '--task', 'demo/c'], "echo 'export const c = () => 3;' > src/c.mjs");
  assert.match(made.out, /Submitted demo\/c/, made.out);

  // Bob's lane writes its task and reads nobody's submission, though one from Alice is waiting.
  const lane = mocked('bob', 'w1', ['boost', '--usd', '1', '--task', 'demo/e'], "echo 'export const e = () => 5;' > src/e.mjs");
  assert.match(lane.out, /Submitted demo\/e/, lane.out);
  assert.doesNotMatch(lane.out, /Reviewing /);
  assert.ok(fs.existsSync(path.join(tmp, 'bob', 'lanes', 'w1', 'repos')));
  assert.deepEqual(fs.readdirSync(path.join(tmp, 'bob', 'lanes', '.held')), [], 'the lane let go of its task');

  // His run outside the lanes is the one that reviews somebody else's waiting submission first.
  const outside = mocked('bob', null, ['run'], 'printf "Fine.\\nVERDICT: APPROVE\\n"');
  assert.match(outside.out, /Reviewing demo\/\w+ from worker .*Review posted: approve/s, outside.out);
  assert.match(outside.out, /1 reviewed, /);
});

test('a holder that lets go while the next in line is looking does not break the queue', async () => {
  // The slot's file can go between a look at the directory and the read of it.
  assert.equal(slotHolder(path.join(tmp, 'no-such-slot')), null);
  write(path.join(tmp, 'a-slot'), '4242');
  assert.equal(slotHolder(path.join(tmp, 'a-slot')), 4242);

  // Six processes pass one slot around as fast as they can. Waiters in one process never meet
  // this: only another process can remove the file in the middle of a look.
  const root = path.join(tmp, 'pass-around');
  const worker = `
    import fs from 'node:fs';
    import path from 'node:path';
    const { inTurn } = await import(${SRC('util.mjs')});
    const root = process.env.TURN_ROOT, mark = path.join(root, 'held');
    let ran = 0, together = 0; const errors = [];
    for (let i = 0; i < 200; i++) {
      try {
        await inTurn('pass', async () => {
          try { fs.writeFileSync(mark, '', { flag: 'wx' }); } catch { together++; return; }
          await new Promise((r) => setImmediate(r));
          fs.rmSync(mark, { force: true });
          ran++;
        }, { root, pollMs: 1 });
      } catch (err) { errors.push(String(err.code || err.message)); }
    }
    console.log(JSON.stringify({ ran, together, errors }));`;
  const results = (await Promise.all(Array.from({ length: 6 }, () => script(worker, { ...process.env, TURN_ROOT: root })))).map((r) => JSON.parse(r.stdout || '{"errors":["no result"]}'));
  assert.deepEqual(results.flatMap((r) => r.errors), []);
  assert.equal(results.reduce((n, r) => n + r.ran, 0), 1200);
  assert.equal(results.reduce((n, r) => n + r.together, 0), 0, 'one slot: never two at once');
  assert.deepEqual(fs.readdirSync(path.join(root, 'lanes', '.turns', 'pass')), []);
});

test('processes that all meet an empty home at once end up with one key', async () => {
  const worker = `
    const { createIdentity } = await import(${SRC('identity.mjs')});
    console.log(createIdentity({ handle: 'first' }).id);`;
  for (let round = 0; round < 8; round++) {
    const env = envOf(`fresh-${round}`);
    const made = await Promise.all(Array.from({ length: 6 }, () => script(worker, env)));
    assert.deepEqual(made.map((r) => r.code), [0, 0, 0, 0, 0, 0], made.map((r) => r.stderr).join('\n'));
    assert.equal(new Set(made.map((r) => r.stdout.trim())).size, 1, 'one key, whoever wrote it');
  }
});

test('a task parked in one lane is parked in every lane and outside them', async () => {
  // Each process names its own clone, as a lane does: <its home>/repos/demo.
  const worker = `
    import path from 'node:path';
    const { SWARM_HOME } = await import(${SRC('util.mjs')});
    const { noteFailure, bindBase, parked } = await import(${SRC('retry-budget.mjs')});
    const { tapFailures } = await import(${SRC('verify.mjs')});
    const mirror = { dir: path.join(SWARM_HOME, 'repos', 'demo'), base: 'a'.repeat(40) };
    const task = { id: 'a', ref: 'demo/a' };
    const [project] = bindBase([{ id: 'demo', tasks: [task] }], mirror.base);
    const step = { name: 'unit', run: 'node --test', exit: 1, failures: tapFailures("not ok 1 - same\\n  ---\\n  code: 'ERR_ASSERTION'\\n  ...") };
    const noted = process.env.NOTE ? noteFailure(mirror, task, step, process.env.NOTE, 1) : null;
    console.log(JSON.stringify({ noted, parked: parked(project, task, mirror.dir) }));`;
  const at = async (lane, note) => JSON.parse((await script(worker, { ...envOf('budget', lane), ...(note ? { NOTE: note } : {}) })).stdout);
  assert.deepEqual(await at('w1', 'first run'), { noted: false, parked: false });
  // The second failure of the same assertion comes from another lane: together they park the task.
  assert.deepEqual(await at('w2', 'second run'), { noted: true, parked: true });
  assert.deepEqual(await at('w3'), { noted: null, parked: true });
  assert.deepEqual(await at(null), { noted: null, parked: true });
  assert.deepEqual(fs.readdirSync(path.join(tmp, 'budget')).filter((f) => f === 'retry-budget'), ['retry-budget']);
  assert.equal(fs.existsSync(path.join(tmp, 'budget', 'lanes', 'w1', 'retry-budget')), false);
});

test('a lane that is still busy keeps its name in the plan for another repository', () => {
  const mini = (name, ids) => {
    const seed = path.join(tmp, `${name}-seed`);
    write(path.join(seed, '.swarm/projects/demo/project.json'), JSON.stringify({ name: 'Demo', paths: ['src/**'], verify: [{ name: 'check', run: 'node -e 0' }] }));
    for (const id of ids) write(path.join(seed, `.swarm/projects/demo/tasks/${id}.md`), `---\ntitle: Add module ${id}\nsize: S\npaths: ["src/${id}.mjs"]\n---\nCreate src/${id}.mjs.\n`);
    write(path.join(seed, 'src/index.mjs'), 'export const main = () => 1;\n');
    sh('git', ['init', '-q', '-b', 'main'], seed);
    sh('git', ['add', '-A'], seed);
    sh('git', ['commit', '-q', '-m', 'seed'], seed);
    const bare = path.join(tmp, `${name}.git`);
    sh('git', ['clone', '-q', '--bare', seed, bare], tmp);
    return bare;
  };
  const one = mini('one', ['a']);
  const two = mini('two', ['x', 'y']);
  write(path.join(tmp, 'multi', 'config.json'), JSON.stringify({ chosen: [one, two] }));
  // Lane w1 begins the only task of the first repository and does not finish it.
  const begun = swarm('multi', 'w1', ['task', 'begin', '--repo', one, '--task', 'demo/a', '--agent', 'claude']);
  assert.equal(begun.json?.task, 'demo/a', begun.out);
  // The plan moves on to the second repository, and w1 is still named as busy there.
  const plan = swarm('multi', null, ['lanes', '--json']);
  assert.equal(plan.json?.repo, two, plan.out);
  assert.deepEqual(plan.json.lanes.map((l) => [l.lane, l.task, Boolean(l.resume)]).sort(),
    [['w1', 'demo/a', true], ['w2', plan.json.lanes[1].task, false], ['w3', plan.json.lanes[2].task, false]]);
  assert.deepEqual(plan.json.lanes.slice(1).map((l) => l.task).sort(), ['demo/x', 'demo/y']);
  swarm('multi', 'w1', ['task', 'abandon', '--session', begun.json.session, '--reason', 'test']);
});

test('a width that is not a number from one to six is refused, not replaced', () => {
  for (const bad of ['many', '0', '2.5', '7', '99']) {
    const r = swarm('alice', null, ['lanes', '--repo', remote, '--width', bad]);
    assert.notEqual(r.code, 0, bad);
    assert.match(r.out, /--width must be a whole number, 6 at most\./, bad);
  }
  const twice = swarm('alice', null, ['lanes', '--repo', remote, '--width', '2', '--width', '5']);
  assert.notEqual(twice.code, 0);
  assert.match(twice.out, /Specify --width only once\./);
});

/** A process that stays until told to go, so its number names a worker that is at work. */
const bystander = (t) => {
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  t.after(() => child.kill('SIGKILL'));
  return child;
};

test('on one machine one worker holds a task, a lane holds one task, and no two lanes share a file', async (t) => {
  const root = path.join(tmp, 'holds');
  const [one, two, three] = [bystander(t), bystander(t), bystander(t)];
  const a = { ref: 'demo/a', paths: ['src/a.mjs', 'site/index.html'] };
  const take = (task, lane, pid, repo = 'demo-repo') => holdTask({ repo, task, lane, pid }, { root });

  assert.deepEqual(await take(a, 'w1', one.pid), { ok: true });
  assert.deepEqual(laneHolds({ root }).map((h) => [h.lane, h.repo, h.task, h.pid, h.session]), [['w1', 'demo-repo', 'demo/a', one.pid, null]]);
  // The same task again, from a lane and from the run outside the lanes.
  assert.deepEqual(await take(a, 'w2', two.pid), { ok: false, reason: 'lane w1 is already on it' });
  assert.deepEqual(await take(a, null, two.pid), { ok: false, reason: 'lane w1 is already on it' });
  // Another task that could change one of its files: a named file, or a pattern that reaches one.
  assert.deepEqual(await take({ ref: 'demo/d', paths: ['src/d.mjs', 'site/index.html'] }, 'w2', two.pid), { ok: false, reason: 'it changes site/index.html, like demo/a in lane w1' });
  assert.deepEqual(await take({ ref: 'demo/e', paths: ['src/**'] }, 'w2', two.pid), { ok: false, reason: 'it changes src/a.mjs, like demo/a in lane w1' });
  // A second task in a lane that is at work.
  assert.deepEqual(await take({ ref: 'demo/b', paths: ['src/b.mjs'] }, 'w1', two.pid), { ok: false, reason: 'lane w1 is already on demo/a, and a lane holds one task' });
  // What does go: a task that shares nothing, and the same names in another repository.
  assert.deepEqual(await take({ ref: 'demo/b', paths: ['src/b.mjs'] }, 'w2', two.pid), { ok: true });
  assert.deepEqual(await take(a, 'w3', three.pid, 'other-repo'), { ok: true });
  // The run outside the lanes is no part of a wave: it is kept only from a task that is taken.
  assert.deepEqual(await take({ ref: 'demo/d', paths: ['site/index.html'] }, null, process.pid), { ok: true });
  assert.deepEqual(await take({ ref: 'demo/d', paths: ['site/index.html'] }, 'w4', process.pid), { ok: false, reason: 'the run outside the lanes is already on it' });
  dropHold({ lane: null, pid: process.pid, root });

  // A worker that let go, and one that ended without letting go, hold nothing.
  dropHold({ lane: 'w2', pid: two.pid, root });
  one.kill('SIGKILL');
  await new Promise((resolve) => one.on('close', resolve));
  assert.deepEqual(laneHolds({ root }).map((h) => h.lane), ['w3']);
  assert.deepEqual(await take(a, 'w2', two.pid), { ok: true });

  // A hold handed to a session lasts as long as the session, not the process that began it.
  const workDir = path.join(root, 'work');
  fs.mkdirSync(workDir, { recursive: true });
  const session = (status) => write(path.join(root, 'lanes', 'w2', 'sessions', 's-1.json'), JSON.stringify({ id: 's-1', status, taskRef: 'demo/a', workDir, expiresAt: new Date(Date.now() + 60_000).toISOString() }));
  session('active');
  bindHold('s-1', { lane: 'w2', pid: two.pid, root });
  two.kill('SIGKILL');
  await new Promise((resolve) => two.on('close', resolve));
  assert.deepEqual(await take(a, 'w5', process.pid), { ok: false, reason: 'lane w2 is already on it' });
  dropHold({ lane: 'w2', pid: two.pid, root }); // a later command in that lane does not let go of the session's task
  assert.deepEqual(laneHolds({ root }).map((h) => [h.lane, h.session]), [['w2', 's-1'], ['w3', null]]);
  session('failed');
  assert.deepEqual(await take(a, 'w5', process.pid), { ok: true });
});

test('lanes that reach for one task at the same moment: one of them gets it', async () => {
  // Six lanes reach for the same task on the same millisecond, forty tasks in a row. A lane that
  // gets one leaves a mark while it holds it: two marks at once are two workers on one task.
  const worker = `
    import fs from 'node:fs';
    import path from 'node:path';
    const { holdTask, dropHold } = await import(${SRC('lanes.mjs')});
    const marks = process.env.MARKS, start = Number(process.env.START);
    let got = 0, together = 0; const errors = [];
    for (let i = 0; i < 40; i++) {
      while (Date.now() < start + i * 60) { /* all six leave on the same tick */ }
      try {
        const mine = await holdTask({ repo: 'demo-repo', task: { ref: 'demo/t' + i, paths: ['src/t' + i + '.mjs'] } });
        if (!mine.ok) continue;
        got++;
        try { fs.writeFileSync(path.join(marks, 't' + i), '', { flag: 'wx' }); } catch { together++; }
        await new Promise((r) => setTimeout(r, 5));
        fs.rmSync(path.join(marks, 't' + i), { force: true });
        dropHold();
      } catch (err) { errors.push(String(err.message)); }
    }
    console.log(JSON.stringify({ got, together, errors }));`;
  const marks = path.join(tmp, 'marks');
  fs.mkdirSync(marks);
  const env = (lane) => ({ ...envOf('race', lane), MARKS: marks, START: String(Date.now() + 1500) });
  const first = env('w1');
  const answers = (await Promise.all(['w1', 'w2', 'w3', 'w4', 'w5', 'w6'].map((lane) => script(worker, { ...env(lane), START: first.START })))).map((r) => JSON.parse(r.stdout || '{"errors":["no result"]}'));
  assert.deepEqual(answers.flatMap((x) => x.errors), []);
  assert.equal(answers.reduce((n, x) => n + x.together, 0), 0, 'never two lanes on one task');
  assert.ok(answers.reduce((n, x) => n + x.got, 0) >= 40, 'and every task was taken by one of them');
  assert.deepEqual(laneHolds({ root: path.join(tmp, 'race') }), []);
});

test('a lane is refused a task that shares a file with another lane, whoever planned the wave', () => {
  const seed = path.join(tmp, 'pair-seed');
  write(path.join(seed, '.swarm/projects/demo/project.json'), JSON.stringify({ name: 'Demo', paths: ['src/**', 'site/**'], verify: [{ name: 'check', run: 'node -e 0' }] }));
  for (const id of ['c', 'd', 'x']) write(path.join(seed, `.swarm/projects/demo/tasks/${id}.md`), `---\ntitle: Add module ${id}\nsize: S\npaths: ${JSON.stringify(id === 'x' ? ['src/x.mjs'] : [`src/${id}.mjs`, 'site/index.html'])}\n---\nCreate src/${id}.mjs.\n`);
  write(path.join(seed, 'site/index.html'), '<!doctype html>\n');
  sh('git', ['init', '-q', '-b', 'main'], seed);
  sh('git', ['add', '-A'], seed);
  sh('git', ['commit', '-q', '-m', 'seed'], seed);
  const pair = path.join(tmp, 'pair.git');
  sh('git', ['clone', '-q', '--bare', seed, pair], tmp);
  const begin = (lane, task) => swarm('pair', lane, ['task', 'begin', '--repo', pair, '--task', task, '--agent', 'claude']);

  // The plan would never put c and d in one wave. A coordinator does it anyway.
  const first = begin('w1', 'demo/c');
  assert.equal(first.json?.task, 'demo/c', first.out);
  const second = begin('w2', 'demo/d');
  assert.equal(second.json?.session, null, second.out);
  assert.equal(second.json.message, 'Task demo/d cannot start here: it changes site/index.html, like demo/c in lane w1. Nothing was claimed.');
  assert.equal(fs.existsSync(path.join(tmp, 'pair', 'lanes', 'w2', 'sessions')), false);
  // A task that shares nothing starts beside it.
  const third = begin('w2', 'demo/x');
  assert.equal(third.json?.task, 'demo/x', third.out);

  // When the first lane is done with its task, the other one is free to start.
  swarm('pair', 'w1', ['task', 'abandon', '--session', first.json.session, '--reason', 'test']);
  const again = begin('w1', 'demo/d');
  assert.equal(again.json?.task, 'demo/d', again.out);
  for (const [lane, r] of [['w1', again], ['w2', third]]) swarm('pair', lane, ['task', 'abandon', '--session', r.json.session, '--reason', 'test']);
  assert.deepEqual(laneHolds({ root: path.join(tmp, 'pair') }), []);
});

test('a busy lane keeps the files of its task, and one in another repository keeps only its name', () => {
  const busy = { ...row('a', ['src/a.mjs', 'site/index.html']), state: 'claimed' };
  const open = [row('a', ['src/a.mjs']), row('p', ['site/*.html']), row('q', ['src/q.mjs'])];
  // Its own repository: its task is not offered again, and nothing that reaches its files starts.
  const here = planLanes(open, { resuming: [{ lane: 'w1', task: 'demo/a', session: 's-1' }], inFlight: [busy] });
  assert.deepEqual(here.lanes.map((l) => [l.lane, l.task]), [['w1', 'demo/a'], ['w2', 'demo/q']]);
  assert.deepEqual(here.later, [{ task: 'demo/p', title: 'Task p', reason: 'changes site/index.html, like demo/a in this wave' }]);
  // Another repository with a task of the same name: that task is this repository's own.
  const there = planLanes(open, { resuming: [{ lane: 'w1', task: 'demo/a', session: 's-1', elsewhere: true }] });
  assert.deepEqual(there.lanes.map((l) => [l.lane, l.task, Boolean(l.resume)]), [['w1', 'demo/a', true], ['w2', 'demo/a', false], ['w3', 'demo/p', false], ['w4', 'demo/q', false]]);
});
