// `swarm boost --lanes`: one amount, several tasks side by side. A local git board and the mock
// runner. No network, no model.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { waveShares, BOOST_MIN_USD } from '../src/boost.mjs';
import { donateArgs } from '../src/mcp.mjs';
import { jobProgress } from '../src/briefing.mjs';

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'swarm.mjs');
const GIT_ENV = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid', GIT_CONFIG_GLOBAL: '/dev/null' };
// As in e2e.test.mjs: no nested OS sandboxes, and CI machines may have none.
const nested = Boolean(process.env.SWARM_SANDBOX) || (process.platform !== 'darwin' && process.env.SWARM_TEST_SANDBOX !== 'auto');
const SANDBOX = nested ? ['--unsafe-no-sandbox'] : [];

// The mock agent reads which file its task asks for, and writes it.
const FILE = `f=$(printf '%s' "$SWARM_PROMPT" | sed -n 's/.*Create \\(src\\/[a-z]*\\.mjs\\).*/\\1/p' | head -1)`;
const WRITE = `${FILE}; echo 'export const f = () => 1;' > "$f"`;
// It first waits until a second agent is at work too. One after another, the first would give up.
const TOGETHER = `${FILE}; : > "$MEET/$(basename "$f")"; n=0; while [ "$(ls "$MEET" | wc -l)" -lt 2 ]; do n=$((n+1)); [ $n -gt 300 ] && exit 1; sleep 0.1; done; echo 'export const f = () => 1;' > "$f"`;

/** A board with one task per entry of `tasks` ({ id: paths }), and a way to run swarm against it. */
function board(t, tasks, limits) {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-boost-lanes-')));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const seed = path.join(tmp, 'seed');
  const write = (f, text) => {
    fs.mkdirSync(path.dirname(path.join(seed, f)), { recursive: true });
    fs.writeFileSync(path.join(seed, f), text);
  };
  write('.swarm/projects/demo/project.json', JSON.stringify({ name: 'Demo', paths: ['src/**', 'site/**'], protect: ['check.mjs'], verify: [{ name: 'check', run: 'node check.mjs' }], review: { quorum: 1 }, ...(limits ? { limits } : {}) }));
  for (const [id, paths] of Object.entries(tasks)) write(`.swarm/projects/demo/tasks/${id}.md`, `---\ntitle: Add module ${id}\nsize: S\npaths: ${JSON.stringify(paths)}\n---\nCreate src/${id}.mjs exporting a function.\n`);
  write('check.mjs', "import fs from 'node:fs';\nfor (const f of fs.readdirSync('src')) { const m = await import('./src/' + f); if (typeof Object.values(m)[0] !== 'function') process.exit(1); }\n");
  write('src/index.mjs', 'export const main = () => 1;\n');
  write('site/index.html', '<!doctype html>\n');
  const git = (args, cwd) => {
    const r = spawnSync('git', args, { cwd, env: { ...process.env, ...GIT_ENV }, encoding: 'utf8' });
    assert.equal(r.status, 0, `git ${args.join(' ')}\n${r.stderr}`);
    return r.stdout;
  };
  git(['init', '-q', '-b', 'main'], seed);
  git(['add', '-A'], seed);
  git(['commit', '-qm', 'seed'], seed);
  const remote = path.join(tmp, 'remote.git');
  git(['clone', '-q', '--bare', seed, remote], tmp);
  const home = path.join(tmp, 'home');
  const meet = path.join(tmp, 'meet');
  fs.mkdirSync(meet);
  const envFor = ({ lane, mock = WRITE, cost = 0, extra = {} } = {}) => {
    const env = { ...process.env, ...GIT_ENV, NO_COLOR: '1', SWARM_HOME: home, SWARM_HANDLE: 'tester', MEET: meet, SWARM_MOCK_CMD: mock, SWARM_MOCK_COST: String(cost), ...extra };
    delete env.SWARM_LANE;
    delete env.SWARM_IDENTITY;
    if (lane) env.SWARM_LANE = lane;
    return env;
  };
  const argv = (args) => [BIN, ...args, '--repo', remote, '--runner', 'mock', ...SANDBOX];
  const swarm = (args, opts) => {
    const r = spawnSync(process.execPath, argv(args), { env: envFor(opts), encoding: 'utf8', timeout: 120000 });
    return { code: r.status, stdout: r.stdout, out: r.stdout + r.stderr };
  };
  const submitted = () => git(['for-each-ref', '--format=%(refname)', 'refs/heads/swarm'], remote).split('\n').filter(Boolean);
  return { home, meet, swarm, submitted, argv, envFor };
}

test('a wave shares what is left of a boost, and never more', () => {
  assert.deepEqual(waveShares(1.3, 2), { lanes: 2, usd: 0.65 });
  assert.deepEqual(waveShares(1, 3), { lanes: 3, usd: 0.33 }, 'whole cents, rounded down: three lanes spend 99 cents at most');
  assert.deepEqual(waveShares(100, 3, { attempts: 2, perRunCap: 3 }), { lanes: 3, usd: 6 }, 'a lane gets no more than one run may spend');
  assert.deepEqual(waveShares(0.6, 4), { lanes: 2, usd: 0.3 }, `fewer lanes when a share would be under $${BOOST_MIN_USD}`);
  assert.deepEqual(waveShares(0.4, 4), { lanes: 1, usd: 0.4 });
  assert.deepEqual(waveShares(Infinity, 4, { attempts: 2, perRunCap: 3 }), { lanes: 4, usd: 6 });
  for (const [left, lanes] of [[0.25, 6], [0.74, 3], [7.01, 6], [499.99, 5]]) {
    const share = waveShares(left, lanes);
    assert.ok(share.usd >= BOOST_MIN_USD && share.lanes * share.usd <= left + 1e-9, JSON.stringify({ left, lanes, share }));
  }
});

test('a boost with lanes works on tasks side by side, under the one amount, as one worker', (t) => {
  const { home, swarm, submitted } = board(t, { a: ['src/a.mjs'], b: ['src/b.mjs'] });
  const r = swarm(['boost', '--usd', '1.3', '--lanes', '2', '--json'], { mock: TOGETHER, cost: 0.6 });
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Side by side: w1 demo\/[ab], w2 demo\/[ab] \(up to \$0\.65 each\)/);
  assert.match(r.out, /w1 .*Submitted demo\/[ab]/);
  assert.match(r.out, /w2 .*Submitted demo\/[ab]/);
  // $0.60 each: what is left is under the least a run starts with, so the boost ends there.
  assert.match(r.out, /less than \$0\.25 of the boost is left/);
  assert.match(r.out, /Boost: \$1\.20 of \$1\.30 used, 2 submitted\./);

  const result = JSON.parse(r.stdout);
  assert.deepEqual({ ...result, tasks: result.tasks.map((x) => [x.task, x.lane, x.status]).sort() },
    { spentUsd: 1.2, submitted: 2, runs: 2, stop: null, tasks: [['demo/a', result.tasks.find((x) => x.task === 'demo/a').lane, 'submitted'], ['demo/b', result.tasks.find((x) => x.task === 'demo/b').lane, 'submitted']] });
  assert.deepEqual(result.tasks.map((x) => x.lane).sort(), ['w1', 'w2']);
  assert.equal(submitted().length, 2);
  // Each lane kept its own clone, and both wrote to the one history as boost runs.
  for (const lane of ['w1', 'w2']) assert.ok(fs.existsSync(path.join(home, 'lanes', lane, 'repos')), lane);
  const history = fs.readFileSync(path.join(home, 'history.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(history.map((h) => [h.status, h.boost]), [['submitted', true], ['submitted', true]]);
});

test('tasks that change one file go one after another, and the boost says why', (t) => {
  const { swarm, submitted } = board(t, { c: ['src/c.mjs', 'site/index.html'], d: ['src/d.mjs', 'site/index.html'] });
  const r = swarm(['boost', '--usd', '2', '--lanes', '3'], { cost: 0.3 });
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, /Side by side/);
  assert.equal(r.out.match(/One task at a time: no two open tasks here can run side by side right now/g)?.length, 1, r.out);
  assert.match(r.out, /Boost: \$0\.60 of \$2\.00 used, 2 submitted\./);
  assert.equal(submitted().length, 2);
});

test('an amount too small for two shares runs one task, with the whole of it', (t) => {
  const { swarm } = board(t, { a: ['src/a.mjs'], b: ['src/b.mjs'] });
  const r = swarm(['boost', '--usd', '0.4', '--lanes', '4', '--dry-run']);
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, /Side by side/);
  assert.match(r.out, /One task at a time: \$0\.40 is left, and each task side by side needs at least \$0\.25/);
  assert.match(r.out, /working \(attempt 1\/1, budget \$0\.40\)/);
});

test('a lane that ends without a result counts as its whole share', (t) => {
  const { swarm } = board(t, { a: ['src/a.mjs'], b: ['src/b.mjs'] });
  // The mock agent stops the lane's own process: nothing is left to report what was spent.
  const r = swarm(['boost', '--usd', '1.3', '--lanes', '2'], { mock: 'kill -9 $PPID', cost: 0.1 });
  assert.equal(r.code, 0, r.out);
  assert.equal(r.out.match(/Lane w[12] ended without a result\. Its whole share \(\$0\.65\) is counted as spent\./g)?.length, 2, r.out);
  assert.match(r.out, /Stopping: a whole wave did not get through\. The rest of the boost is not spent\./);
  assert.match(r.out, /Boost: \$1\.30 of \$1\.30 used, 0 submitted\./);
});

test('a lane takes a boost on one task, and --lanes takes one to six', (t) => {
  const { swarm } = board(t, { a: ['src/a.mjs'] });
  const scope = swarm(['boost', '--usd', '1'], { lane: 'w1' });
  assert.notEqual(scope.code, 0);
  assert.match(scope.out, /In a lane a boost works on one task: add --task/);
  const nested = swarm(['boost', '--usd', '1', '--task', 'demo/a', '--lanes', '2'], { lane: 'w1' });
  assert.match(nested.out, /A lane holds one task\. Use --lanes without SWARM_LANE\./);
  for (const bad of ['0', '7', '2.5', 'many']) {
    const r = swarm(['boost', '--usd', '1', '--lanes', bad]);
    assert.notEqual(r.code, 0, bad);
    assert.match(r.out, /--lanes must be a whole number from 1 to 6\./, bad);
    assert.doesNotMatch(r.out, /Syncing/, 'checked before anything is read');
  }
  const twice = swarm(['boost', '--usd', '1', '--lanes', '9', '--lanes', '2']);
  assert.notEqual(twice.code, 0);
  assert.match(twice.out, /Specify --lanes only once\./);
  // One named task has nothing beside it: the boost runs it alone.
  const one = swarm(['boost', '--usd', '1', '--task', 'demo/a', '--lanes', '3', '--dry-run']);
  assert.equal(one.code, 0, one.out);
  assert.doesNotMatch(one.out, /Side by side|One task at a time/);
  assert.match(one.out, /Boost: \$0\.00 of \$1\.00 used, 0 submitted\./);
});

test('the connector passes lanes to a boost, and refuses them on a leftover run', () => {
  assert.deepEqual(donateArgs({ boost_usd: 20, project: 'core', lanes: 4 }).filter((a) => a !== '--unsafe-no-sandbox'), ['boost', '--project', 'core', '--usd', '20', '--lanes', '4']);
  assert.ok(!donateArgs({ boost_unlimited: true, lanes: 1 }).includes('--lanes'));
  assert.throws(() => donateArgs({ lanes: 3 }), /lanes needs boost_usd or boost_unlimited: a leftover run does one task at a time\./);
  for (const lanes of [0, 7, 2.5, '2']) assert.throws(() => donateArgs({ boost_usd: 5, lanes }), /lanes must be a whole number from 1 to 6\./, String(lanes));
  // Several at once is chosen by a person who is watching, never by a schedule.
  assert.throws(() => donateArgs({ boost_usd: 5, lanes: 3, unattended: true }), /lanes is for a run the user is watching: an unattended run does one task at a time\./);
  assert.ok(donateArgs({ boost_usd: 5, lanes: 1, unattended: true }).includes('boost'));
});

test('every wave shares what is left then, and each lane is given its share and no more', (t) => {
  const { swarm } = board(t, { a: ['src/a.mjs'], b: ['src/b.mjs'], c: ['src/c.mjs'], d: ['src/d.mjs'] });
  const r = swarm(['boost', '--usd', '3', '--lanes', '2'], { cost: 0.5 });
  assert.equal(r.code, 0, r.out);
  // $3.00 for two lanes, then the $2.00 that is left for two lanes.
  assert.deepEqual(r.out.match(/Side by side: .*\(up to \$\d+\.\d\d each\)/g)?.map((l) => l.match(/\$(\d+\.\d\d) each/)[1]), ['1.50', '1.00'], r.out);
  // The amount a lane itself works under is its share, not the boost's.
  assert.deepEqual(r.out.match(/^w\d Boost: up to \$\d+\.\d\d on task/gm)?.map((l) => l.match(/\$(\d+\.\d\d)/)[1]).sort(), ['1.00', '1.00', '1.50', '1.50'], r.out);
  assert.match(r.out, /Boost: \$2\.00 of \$3\.00 used, 4 submitted\./);
});

test('an agent that cannot start in a lane stops the boost after that wave', (t) => {
  const { swarm, submitted } = board(t, { a: ['src/a.mjs'], b: ['src/b.mjs'], c: ['src/c.mjs'], d: ['src/d.mjs'] });
  const r = swarm(['boost', '--usd', '4', '--lanes', '2', '--json'], { mock: 'echo "not signed in" >&2; exit 1', extra: { SWARM_MOCK_NOT_STARTED: '1' } });
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Stopping: the agent did not start on this machine\. The rest of the boost is not spent\./);
  const result = JSON.parse(r.stdout);
  assert.deepEqual([result.stop, result.runs, result.submitted, result.spentUsd], ['setup', 2, 0, 0], r.out);
  assert.equal(submitted().length, 0);
});

test('a wave holds no more tasks than the project lets one worker hold', (t) => {
  const { swarm } = board(t, { a: ['src/a.mjs'], b: ['src/b.mjs'], c: ['src/c.mjs'], d: ['src/d.mjs'] }, { claimsPerWorker: 2 });
  const r = swarm(['boost', '--usd', '4', '--lanes', '4', '--dry-run']);
  assert.equal(r.code, 0, r.out);
  assert.equal(r.out.match(/Side by side: w1 demo\/[a-d], w2 demo\/[a-d] \(/g)?.length, 2, r.out);
  assert.doesNotMatch(r.out, /\bw3\b/);
});

for (const [signal, code] of [['SIGTERM', 143], ['SIGINT', 130]]) {
  test(`stopping the boost (${signal}) stops its lanes and their agents, and ends after they have`, async (t) => {
    const { home, meet, argv, envFor } = board(t, { a: ['src/a.mjs'], b: ['src/b.mjs'] });
    // Each mock agent leaves the number of its lane's process, works for a while, then says it is done.
    const mock = `${FILE}; echo $PPID > "$MEET/$(basename "$f")"; sleep 3; : > "$MEET/done-$(basename "$f")"`;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
    const boost = spawn(process.execPath, argv(['boost', '--usd', '2', '--lanes', '2']), { env: envFor({ mock }), stdio: 'ignore' });
    const ended = new Promise((resolve) => boost.on('close', (exit, by) => resolve({ code: exit, signal: by })));
    for (let i = 0; i < 300 && fs.readdirSync(meet).length < 2; i++) await sleep(100);
    const lanes = fs.readdirSync(meet).map((f) => Number(fs.readFileSync(path.join(meet, f), 'utf8')));
    t.after(() => lanes.forEach((pid) => { try { process.kill(-pid, 'SIGKILL'); } catch { /* gone, as it should be */ } }));
    assert.equal(lanes.length, 2, 'both lanes are at work');
    assert.ok(lanes.every(alive));
    // Only the boost is told to stop, as when its job is stopped. It passes that on.
    boost.kill(signal);
    assert.deepEqual(await ended, { code, signal: null });
    // The boost ended after its lanes, so none is left behind holding a turn or a task.
    assert.deepEqual(lanes.map(alive), [false, false]);
    const holds = path.join(home, 'lanes', '.held');
    assert.deepEqual(fs.readdirSync(holds).filter((f) => f.endsWith('.json') && alive(JSON.parse(fs.readFileSync(path.join(holds, f), 'utf8')).pid)), []);
    // An agent left running would have finished its work, and gone on spending.
    await sleep(3500);
    assert.deepEqual(fs.readdirSync(meet).filter((f) => f.startsWith('done-')), []);
  });
}

test('a lane of a boost is refused a task that shares a file with a lane at work', async (t) => {
  const { home, meet, argv, envFor, submitted } = board(t, { a: ['src/a.mjs', 'site/index.html'], b: ['src/b.mjs', 'site/index.html'] });
  // Lane w1 is at work on a until told to go on.
  const wait = `${FILE}; n=0; while [ ! -e "$MEET/go" ]; do n=$((n+1)); [ $n -gt 600 ] && exit 1; sleep 0.1; done; echo 'export const f = () => 1;' > "$f"`;
  const lane = (name, task, mock) => new Promise((resolve) => {
    const child = spawn(process.execPath, argv(['boost', '--usd', '1', '--task', task, '--json']), { env: envFor({ lane: name, mock }), stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
  const first = lane('w1', 'demo/a', wait);
  const held = path.join(home, 'lanes', '.held', 'w1.json');
  for (let i = 0; i < 300 && !fs.existsSync(held); i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal(JSON.parse(fs.readFileSync(held, 'utf8')).task, 'demo/a');

  // A coordinator starts b beside it, though the plan would not have.
  const second = await lane('w2', 'demo/b');
  assert.match(second.stderr, /Not starting demo\/b here: it changes site\/index\.html, like demo\/a in lane w1\./);
  const result = JSON.parse(second.stdout);
  assert.deepEqual([result.submitted, result.spentUsd], [0, 0], second.stdout);
  assert.equal(submitted().length, 0);

  fs.writeFileSync(path.join(meet, 'go'), '');
  assert.equal(JSON.parse((await first).stdout).submitted, 1);
  assert.equal(fs.existsSync(held), false, 'the lane let go when its task was done');
  // With a out of the way, b starts.
  assert.equal(JSON.parse((await lane('w2', 'demo/b')).stdout).submitted, 1);
});

test('a job that runs a wave is not done when one lane has submitted', () => {
  const log = [
    '› Syncing /tmp/remote.git',
    'Boost: up to $4.00 on /tmp/remote.git. This spends your plan quota now, beyond leftovers.',
    '',
    'Side by side: w1 demo/a, w2 demo/b (up to $2.00 each)',
    'w1 › Claiming demo/a: Add module a',
    'w2 › Claiming demo/b: Add module b',
    'w2 › Agent mock working (attempt 1 of 2)',
    'w1 ✓ Submitted demo/a → refs/heads/swarm/demo/a/1  ($0.60 API-equivalent, 1s)',
  ];
  assert.deepEqual(jobProgress(log.join('\n')), { step: 5, now: '2 tasks side by side, 1 submitted', done: false });
  log.push('w2 ✗ Agent mock failed', '! Lane w2 ended without a result. Its whole share ($2.00) is counted as spent.');
  assert.equal(jobProgress(log.join('\n')).done, false, 'the lanes have ended, the boost has not');
  log.push('', 'Boost: $2.60 of $4.00 used, 1 submitted.');
  assert.deepEqual(jobProgress(log.join('\n')), { step: 7, now: 'Boost finished', done: true });
});
