// The MCP connector end to end, over real stdio, against a bare repository on disk.
// Connector mode needs no model: the test plays the host agent and edits through the file tools.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { costText } from '../src/board/github.mjs';
import { readHistory } from '../src/history.mjs';
import { resolveInside } from '../src/session.mjs';

function assertUnmetered(usage) {
  assert.ok(Number.isFinite(usage.durationMs) && usage.durationMs >= 0);
  for (const key of ['inputTokens', 'outputTokens', 'costUsd', 'turns']) {
    assert.equal(usage[key], undefined, key);
  }
  assert.equal(costText(usage), 'cost unmetered');
}

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'swarm.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-mcp-')));
const remote = path.join(tmp, 'remote.git');
const GIT_ENV = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid', GIT_CONFIG_GLOBAL: '/dev/null' };
// SWARM_TEST_SANDBOX=auto makes Linux use its real sandbox (bubblewrap) instead of none.
const nested = Boolean(process.env.SWARM_SANDBOX) || (process.platform !== 'darwin' && process.env.SWARM_TEST_SANDBOX !== 'auto');

function sh(cmd, args, cwd) {
  const r = spawnSync(cmd, args, { cwd, env: { ...process.env, ...GIT_ENV }, encoding: 'utf8' });
  assert.equal(r.status, 0, `${cmd} ${args.join(' ')}\n${r.stderr}`);
  return r.stdout;
}
const write = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};

/** A minimal MCP client: one JSON-RPC message per line. */
// Every server started here is killed at the end, so a failing test fails instead of hanging.
const children = [];
function connect(home, env = {}) {
  const child = (children[children.length] = spawn(process.execPath, [BIN, 'mcp'], {
    env: { ...process.env, ...GIT_ENV, SWARM_HOME: path.join(tmp, home), ...(nested ? { SWARM_UNSAFE_NO_SANDBOX: '1' } : {}), ...env },
    stdio: ['pipe', 'pipe', 'ignore'],
  }));
  const waiting = new Map();
  readline.createInterface({ input: child.stdout }).on('line', (line) => {
    const msg = JSON.parse(line); // anything that is not protocol on stdout fails the test here
    waiting.get(msg.id)?.(msg);
    waiting.delete(msg.id);
  });
  let next = 1;
  const request = (method, params) =>
    new Promise((resolve) => {
      const id = next++;
      waiting.set(id, resolve);
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  const call = async (name, args = {}) => {
    const res = await request('tools/call', { name, arguments: args });
    const text = res.result.content[0].text;
    return res.result.isError ? { error: text } : JSON.parse(text);
  };
  return { request, call, close: () => child.stdin.end() };
}

test.before(() => {
  const seed = path.join(tmp, 'seed');
  write(
    path.join(seed, '.swarm/projects/demo/project.json'),
    JSON.stringify({ name: 'Demo', paths: ['src/**', 'package.json'], protect: ['check.mjs'], verify: [{ name: 'check', run: 'node check.mjs' }], review: { quorum: 1 } }),
  );
  for (const t of ['one', 'two', 'three', 'four', 'five']) write(path.join(seed, `.swarm/projects/demo/tasks/${t}.md`), `---\ntitle: Add module ${t}\nsize: S\n---\nCreate src/${t}.mjs exporting a function.\n`);
  write(path.join(seed, 'check.mjs'), "import fs from 'node:fs';\nfor (const f of fs.readdirSync('src')) { const m = await import('./src/' + f); if (typeof Object.values(m)[0] !== 'function') process.exit(1); }\n");
  write(path.join(seed, 'src/index.mjs'), 'export const main = () => 1;\n');
  write(path.join(seed, 'README.md'), 'needle in the readme\n');
  sh('git', ['init', '-q', '-b', 'main'], seed);
  sh('git', ['add', '-A'], seed);
  sh('git', ['commit', '-q', '-m', 'seed'], seed);
  sh('git', ['init', '-q', '--bare', '-b', 'main', remote], tmp);
  sh('git', ['push', '-q', remote, 'main'], seed);
});

test.after(() => {
  for (const child of children) child.kill();
  fs.rmSync(tmp, { recursive: true, force: true });
});

const refs = (prefix) => sh('git', ['for-each-ref', '--format=%(refname)', prefix], remote).split('\n').filter(Boolean);

test('protocol: initialize, tool list, unknown method, notification', async () => {
  const c = connect('proto', { SWARM_REPO: remote });
  const init = await c.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } });
  assert.equal(init.result.protocolVersion, '2025-06-18');
  assert.equal(init.result.serverInfo.name, 'swarm');
  const { tools } = (await c.request('tools/list')).result;
  assert.ok(tools.length >= 15);
  for (const t of tools) assert.equal(t.inputSchema.type, 'object', t.name);
  assert.equal((await c.request('nope/nope')).error.code, -32601);
  const status = await c.call('swarm_status');
  assert.match(status.worker.id, /^[0-9a-f]{16}$/);
  // The status says whether a finished task could be submitted from here, before any is started.
  assert.deepEqual(status.canSubmit, { ok: true, route: 'direct' });
  assert.equal(status.waitingToSubmit, 0);
  c.close();
});

test('briefing: what the host shows before anything is spent', async () => {
  const c = connect('brief');
  assert.ok((await c.request('tools/list')).result.tools.some((t) => t.name === 'swarm_brief'));
  const b = await c.call('swarm_brief', { repo: remote, probe_quota: false });
  assert.equal(b.quota.known, false);
  assert.equal(typeof b.quota.headline, 'string');
  const demo = b.projects.find((p) => p.id === `${remote}#demo`);
  assert.equal(demo.name, 'Demo');
  assert.equal(demo.chosen, true);
  assert.ok(demo.openTasks >= 1);
  assert.match(b.next.task, /^demo\//);
  assert.equal(b.steps.length, 7);
  assert.equal(b.willRun, true);
  assert.match(b.steps[0], /agent/);
  assert.ok(b.steps[2].startsWith('Accelerating Demo: 1 of '));
  assert.ok(b.steps.every((line) => line.split(/\s+/).length <= 7));
  assert.ok(b.choices.some((ch) => ch.id === demo.id && ch.current));
  assert.ok(b.text.length >= 2);
  // The task it names is one the run can be told to do.
  const begun = await c.call('swarm_begin', { repo: remote, task: b.next.task, agent: 'test-host' });
  assert.equal(begun.task, b.next.task);
  const board = (await c.request('tools/call', { name: 'swarm_project', arguments: { session: begun.session } })).result;
  assert.equal(board.structuredContent.focus, begun.task);
  assert.equal(board.structuredContent.running, true);
  assert.equal(board.structuredContent.repo, null);
  assert.match(board.content[0].text, /Writing changes/);
  assert.ok(!JSON.stringify(board).includes(tmp));
  await c.call('swarm_abandon', { session: begun.session, reason: 'test' });
  c.close();
});

test('connector mode: confined file tools, verifier feedback, signed submission', async () => {
  const c = connect('host');
  const begun = await c.call('swarm_begin', { repo: remote, task: 'demo/one', agent: 'test-host', model: 'none' });
  assert.equal(begun.task, 'demo/one', JSON.stringify(begun));
  assert.match(begun.instructions, /swarm_finish/);
  assert.equal(begun.attemptsLeft, 3);
  assert.match(begun.instructions, /Attempts remaining, including this one: 3/);
  assert.match(begun.instructions, /only when the specific test files match the allowed paths and are not protected/);
  if (nested) {
    assert.equal(begun.verifySandbox, 'none');
    assert.match(begun.instructions, /UNSANDBOXED/);
  }
  const s = begun.session;
  assert.equal(refs('refs/swarm/claims').length, 1);

  // Reading and searching work; the clone is all there is.
  assert.ok((await c.call('swarm_list', { session: s })).files.includes('src/index.mjs'));
  assert.match((await c.call('swarm_read', { session: s, path: 'src/index.mjs' })).text, /main/);
  assert.match((await c.call('swarm_search', { session: s, pattern: 'needle' })).matches[0], /^README\.md:1:/);

  // The file tools refuse everything outside the task's box.
  assert.match((await c.call('swarm_read', { session: s, path: '../../etc/passwd' })).error, /leaves the repository/);
  assert.match((await c.call('swarm_read', { session: s, path: '/etc/passwd' })).error, /relative/);
  assert.match((await c.call('swarm_read', { session: s, path: '.git/config' })).error, /\.git/);
  assert.match((await c.call('swarm_write', { session: s, path: 'check.mjs', content: 'process.exit(0)' })).error, /protected/);
  assert.match((await c.call('swarm_write', { session: s, path: 'README.md', content: 'x' })).error, /outside the paths/);
  assert.match((await c.call('swarm_write', { session: s, path: '.swarm/projects/demo/project.json', content: '{}' })).error, /protected/);
  assert.match((await c.call('swarm_delete', { session: s, path: 'check.mjs' })).error, /protected/);

  // A wrong change is caught by the sandboxed verifier and comes back as feedback.
  await c.call('swarm_write', { session: s, path: 'src/one.mjs', content: 'export const one = 1;\n' });
  const bad = await c.call('swarm_finish', { session: s, summary: 'first try' });
  assert.equal(bad.ok, false);
  assert.equal(bad.failedStep, 'check');
  assert.equal(bad.attemptsLeft, 2);
  assert.deepEqual(refs('refs/heads/swarm'), []);
  const resumed = await c.call('swarm_begin', { repo: remote, task: 'demo/one', agent: 'test-host' });
  assert.equal(resumed.session, s);
  assert.equal(resumed.attemptsLeft, 2);
  assert.match(resumed.instructions, /Attempts remaining, including this one: 2/);

  // Fix it with an exact-text edit; ambiguous edits are refused.
  assert.match((await c.call('swarm_edit', { session: s, path: 'src/one.mjs', old_text: 'nope', new_text: 'x' })).error, /not found/);
  await c.call('swarm_edit', { session: s, path: 'src/one.mjs', old_text: 'const one = 1;', new_text: 'const one = () => 1;' });
  // The verifier now passes, but the manifest still needs the task's permission.
  await c.call('swarm_write', { session: s, path: 'package.json', content: '{"dependencies":{"helper":"^1"}}' });
  const denied = await c.call('swarm_finish', { session: s, summary: 'Added helper' });
  assert.equal(denied.failedStep, 'practices');
  assert.match(denied.problem, /unapproved dependency helper/);
  assert.equal(denied.attemptsLeft, 1);
  assert.deepEqual(refs('refs/heads/swarm'), []);
  await c.call('swarm_delete', { session: s, path: 'package.json' });
  const good = await c.call('swarm_finish', { session: s, summary: 'Added src/one.mjs exporting a function.' });
  assert.equal(good.ok, true, JSON.stringify(good));
  assert.deepEqual(good.verified, ['check']);

  // Exactly one submission branch, shaped work + receipt, with the host recorded as self-reported.
  const [branch] = refs('refs/heads/swarm');
  assert.match(branch, /^refs\/heads\/swarm\/demo\/one\//);
  assert.equal(sh('git', ['rev-list', '--count', `main..${branch}`], remote).trim(), '2');
  const receiptFile = sh('git', ['diff', '--name-only', `${branch}~1`, branch], remote).trim();
  const receipt = JSON.parse(sh('git', ['show', `${branch}:${receiptFile}`], remote));
  assert.equal(receipt.agent.runner, 'connector:test-host');
  assertUnmetered(receipt.usage);
  assert.equal(receipt.agent.selfReported, true);
  assert.equal(receipt.attempts, 3);
  assert.deepEqual(refs('refs/swarm/claims'), []);

  // Asking again returns the stored outcome; the session is closed to further edits.
  assert.equal((await c.call('swarm_finish', { session: s, summary: 'again' })).where, good.where);
  assert.match((await c.call('swarm_write', { session: s, path: 'src/x.mjs', content: 'x' })).error, /submitted/);
  c.close();
});

test('connector mode: abandoning releases the claim; an unfinished session is resumed', async () => {
  const c = connect('host');
  const begun = await c.call('swarm_begin', { repo: remote, task: 'demo/two' });
  assert.equal(refs('refs/swarm/claims').length, 1);
  assert.deepEqual(await c.call('swarm_pulse', { session: begun.session }), { github: false });
  const again = await c.call('swarm_begin', { repo: remote, task: 'demo/three' });
  assert.equal(again.session, null);
  assert.deepEqual(again.unfinished, { session: begun.session, task: 'demo/two', expiresAt: begun.expiresAt });
  const out = await c.call('swarm_abandon', { session: begun.session, reason: 'cannot be done' });
  assert.match(out.problem, /Abandoned/);
  assert.deepEqual(refs('refs/swarm/claims'), []);
  const tasks = (await c.call('swarm_tasks', { repo: remote })).tasks;
  assert.equal(tasks.find((t) => t.task === 'demo/two').state, 'open');
  assert.equal(tasks.find((t) => t.task === 'demo/one').state, 'claimed'); // submitted, awaiting merge
  c.close();
});

test('delegate mode: a background job runs the CLI and can be polled', async () => {
  const c = connect('delegate', { SWARM_MOCK_CMD: "echo 'export const three = () => 3;' > src/three.mjs" });
  const started = await c.call('swarm_donate', { repo: remote, task: 'demo/three', runner: 'mock' });
  assert.equal(started.state, 'running', JSON.stringify(started));
  let status;
  for (let i = 0; i < 120; i++) {
    status = await c.call('swarm_job', { job: started.job });
    if (status.state === 'finished') break;
    await new Promise((r) => setTimeout(r, 250));
  }
  assert.equal(status.state, 'finished');
  assert.match(status.log, /Submitted demo\/three/, status.log);
  // The finished job is on the last checklist step, and says so in the status line.
  assert.deepEqual({ step: status.progress.step, done: status.progress.done, status: status.progress.status }, { step: 7, done: true, status: 'Pull request opened' });
  assert.equal(refs('refs/heads/swarm').filter((r) => r.includes('/three/')).length, 1);
  c.close();
});

test('unattended jobs report only their own outcome and skip the offer probe', async () => {
  const c = connect('scheduled', { SWARM_REPO: remote });
  const started = await c.call('swarm_donate', { task: 'demo/missing', runner: 'mock', unattended: true });
  let status;
  for (let i = 0; i < 120; i++) {
    status = await c.call('swarm_job', { job: started.job });
    if (status.state === 'finished') break;
    await new Promise(r => setTimeout(r, 250));
  }
  assert.equal(status.report, 'No matching task is available.', JSON.stringify(status));
  assert.equal(status.after, undefined);
  assert.equal(status.log, undefined);
  assert.equal(fs.existsSync(path.join(tmp, 'scheduled', 'jobs', started.job + '.after.json')), false);
  c.close();
});

test('shell mode: an agent with its own tools edits the clone, Swarm verifies and submits', () => {
  // This is the path a cloud session takes: no connector, just the CLI printing JSON.
  const env = { ...process.env, ...GIT_ENV, NO_COLOR: '1', SWARM_HOME: path.join(tmp, 'cloud'), CLAUDE_CODE_REMOTE: 'true', SWARM_HANDLE: 'cloud-test' };
  const swarm = (args) => {
    const r = spawnSync(process.execPath, [BIN, ...args], { env, encoding: 'utf8' });
    return { code: r.status, json: r.stdout.trim() ? JSON.parse(r.stdout) : null, err: r.stderr };
  };
  // The skill runs doctor first and stops if it fails. In a cloud session the VM is the
  // sandbox, so doctor must not apply its isolation self-test there (a real cloud run failed on it).
  const doctor = spawnSync(process.execPath, [BIN, 'doctor', '--repo', remote], { env, encoding: 'utf8' });
  assert.match(doctor.stdout + doctor.stderr, /✓ sandbox: cloud-vm/);
  assert.match(doctor.stdout + doctor.stderr, /✓ can submit to /);
  assert.doesNotMatch(doctor.stdout + doctor.stderr, /✗ sandbox/);
  const begun = swarm(['task', 'begin', '--repo', remote, '--task', 'demo/two', '--agent', 'cloud-session']);
  assert.equal(begun.json.task, 'demo/two', begun.err);
  assert.ok(fs.existsSync(path.join(begun.json.workDir, 'src/index.mjs')));
  assert.match(begun.json.instructions, /task finish --session/);
  assert.match(begun.json.instructions, /You may run the verify steps yourself/);
  assert.equal(begun.json.verifySandbox, 'cloud-vm');
  assert.match(begun.json.instructions, /network follows its allowlist/);
  assert.match(begun.json.instructions, /Attempts remaining, including this one: 3/);

  // An agent that commits on its own, even on another branch, gets a recoverable failure naming
  // the way back, and following it word for word keeps the change.
  const work = begun.json.workDir;
  sh('git', ['checkout', '-qb', 'side'], work);
  fs.writeFileSync(path.join(work, 'src/two.mjs'), 'export const two = () => 2;\n');
  sh('git', ['add', '-A'], work);
  sh('git', ['commit', '-qm', 'agent commit'], work);
  const committed = swarm(['task', 'finish', '--session', begun.json.session, '--summary', 'x']);
  assert.equal(committed.code, 1, committed.err);
  assert.equal(committed.json.failedStep, 'policy');
  const advice = [...committed.json.problem.matchAll(/`git ([^`]+)`/g)].map((m) => m[1].split(' '));
  assert.deepEqual(advice.map((a) => a[0]), ['reset', 'checkout'], committed.json.problem);
  for (const args of advice) sh('git', args, work);
  assert.equal(fs.readFileSync(path.join(work, 'src/two.mjs'), 'utf8'), 'export const two = () => 2;\n');

  // Editing a protected file directly is caught by the policy check at the end.
  fs.writeFileSync(path.join(begun.json.workDir, 'check.mjs'), 'process.exit(0)\n');
  const bad = swarm(['task', 'finish', '--session', begun.json.session, '--summary', 'x']);
  assert.equal(bad.code, 1);
  assert.equal(bad.json.failedStep, 'policy');

  sh('git', ['checkout', 'HEAD', '--', 'check.mjs'], begun.json.workDir); // undo the edit, as an agent would
  const good = swarm(['task', 'finish', '--session', begun.json.session, '--summary', 'Added src/two.mjs.']);
  assert.equal(good.code, 0, good.err);
  assert.equal(good.json.ok, true);
  assert.equal(good.json.sandbox, 'cloud-vm');

  const [branch] = refs('refs/heads/swarm').filter((r) => r.includes('/two/'));
  assert.equal(sh('git', ['show', `${branch}~1:src/two.mjs`], remote), 'export const two = () => 2;\n'); // the committed change survived
  const receiptFile = sh('git', ['diff', '--name-only', `${branch}~1`, branch], remote).trim();
  const receipt = JSON.parse(sh('git', ['show', `${branch}:${receiptFile}`], remote));
  assert.equal(receipt.agent.runner, 'shell:cloud-session');
  assertUnmetered(receipt.usage);
  const entry = readHistory(path.join(env.SWARM_HOME, 'history.jsonl')).find(row => row.task === 'demo/two' && row.status === 'submitted');
  assert.ok(entry);
  assert.equal(entry.usage?.costUsd, undefined);
  assert.equal(receipt.signer.handle, 'cloud-test');
  assert.equal(receipt.sandbox, 'cloud-vm');
});

test('no task is started where its result could not be submitted', () => {
  // What happened in a real session: a shell with a dead GitHub login did a whole task, then had
  // nowhere to send it and handed the user patch files. Swarm now finds out first.
  const home = path.join(tmp, 'noaccess');
  const env = { ...process.env, ...GIT_ENV, NO_COLOR: '1', SWARM_HOME: home, CLAUDE_CODE_REMOTE: 'true', SWARM_HANDLE: 'noaccess-test' };
  const swarm = (args) => {
    const r = spawnSync(process.execPath, [BIN, ...args], { env, encoding: 'utf8' });
    return { code: r.status, out: r.stdout + r.stderr, json: () => JSON.parse(r.stdout) };
  };
  assert.equal(swarm(['tasks', '--repo', remote, '--json']).code, 0); // makes the local mirror
  // Reading still works; pushing does not.
  sh('git', ['config', 'remote.origin.pushurl', path.join(tmp, 'nowhere.git')], path.join(home, 'repos', 'local-remote'));
  const claimsBefore = refs('refs/swarm/claims').length;

  assert.match(swarm(['doctor', '--repo', remote]).out, /✗ can submit to /);

  const brief = swarm(['brief', '--json', '--no-quota', '--repo', remote]).json();
  assert.equal(brief.willRun, false);
  assert.deepEqual(brief.steps, ['Cannot submit from here', 'No task started, nothing spent']);
  assert.match(brief.blocked.reason, /refused a push/);

  const begun = swarm(['task', 'begin', '--repo', remote, '--task', 'demo/four', '--agent', 'cloud-session']).json();
  assert.equal(begun.session, null);
  assert.equal(begun.blocked, true);
  assert.match(begun.message, /Cannot submit from this session: .*Do not do the task another way.*do not ask the user to run commands/);

  const ran = swarm(['run', '--repo', remote, '--task', 'demo/four', '--runner', 'mock']);
  assert.match(ran.out, /Cannot submit from here: .*No task was started/);
  assert.doesNotMatch(ran.out, /Agent mock working|Claiming/);

  // Nothing was claimed, and no work directory was made.
  assert.equal(refs('refs/swarm/claims').length, claimsBefore);
  assert.equal(fs.existsSync(path.join(home, 'work')), false);
});

test('verified work that cannot be submitted is kept and goes out by itself on the next run', () => {
  const home = path.join(tmp, 'held');
  const env = { ...process.env, ...GIT_ENV, NO_COLOR: '1', SWARM_HOME: home, CLAUDE_CODE_REMOTE: 'true', SWARM_HANDLE: 'held-test' };
  const swarm = (args) => {
    const r = spawnSync(process.execPath, [BIN, ...args], { env, encoding: 'utf8' });
    return { code: r.status, json: r.stdout.trim() ? JSON.parse(r.stdout) : null, err: r.stderr };
  };
  const outbox = () => (fs.existsSync(path.join(home, 'outbox')) ? fs.readdirSync(path.join(home, 'outbox')) : []);
  const submitted = (task) => refs('refs/heads/swarm').filter((r) => r.includes(`/${task}/`));

  const begun = swarm(['task', 'begin', '--repo', remote, '--task', 'demo/four', '--agent', 'cloud-session']);
  assert.equal(begun.json.task, 'demo/four', begun.err);
  fs.writeFileSync(path.join(begun.json.workDir, 'src/four.mjs'), 'export const four = () => 4;\n');

  // The project goes out of reach after the work is done: it takes no submissions for a while.
  const hook = path.join(remote, 'hooks', 'pre-receive');
  write(hook, '#!/bin/sh\nwhile read old new ref; do case "$ref" in refs/heads/swarm/*) echo "down for maintenance" >&2; exit 1;; esac; done\n');
  fs.chmodSync(hook, 0o755);

  const kept = swarm(['task', 'finish', '--session', begun.json.session, '--summary', 'Added src/four.mjs.']);
  assert.equal(kept.code, 0, kept.err);
  assert.equal(kept.json.ok, true);
  assert.equal(kept.json.held, true);
  assert.match(kept.json.note, /submits it at the start of its next run.*nothing for you or the user to do/);
  assert.equal(kept.json.where, undefined);
  assert.equal(submitted('four').length, 0);
  assert.equal(outbox().length, 1);
  assert.ok(fs.existsSync(begun.json.workDir));
  // Asking again gives the same answer instead of redoing or losing anything.
  assert.equal(swarm(['task', 'finish', '--session', begun.json.session, '--summary', 'x']).json.held, true);

  // Still out of reach on the next run: the work keeps waiting, and the new task goes ahead.
  const next = swarm(['task', 'begin', '--repo', remote, '--task', 'demo/five', '--agent', 'cloud-session']);
  assert.equal(next.json.task, 'demo/five', next.err);
  assert.equal(next.json.earlierWorkSubmitted, undefined);
  assert.equal(outbox().length, 1);
  swarm(['task', 'abandon', '--session', next.json.session, '--reason', 'test']);

  // Back in reach: the next run submits the kept work first, with its signed receipt, unasked.
  fs.rmSync(hook);
  const later = swarm(['task', 'begin', '--repo', remote, '--task', 'demo/five', '--agent', 'cloud-session']);
  assert.equal(later.json.task, 'demo/five', later.err);
  assert.deepEqual(later.json.earlierWorkSubmitted.map((x) => x.task), ['demo/four']);
  assert.equal(outbox().length, 0);
  assert.equal(fs.existsSync(begun.json.workDir), false);
  const [branch] = submitted('four');
  const receiptFile = sh('git', ['diff', '--name-only', `${branch}~1`, branch], remote).trim();
  assert.equal(JSON.parse(sh('git', ['show', `${branch}:${receiptFile}`], remote)).signer.handle, 'held-test');
  swarm(['task', 'abandon', '--session', later.json.session, '--reason', 'test']);
});

test('a key supplied by the environment signs as the same worker everywhere', () => {
  const home = path.join(tmp, 'idhome');
  const env = { ...process.env, NO_COLOR: '1', SWARM_HOME: home, SWARM_HANDLE: 'porter' };
  const run = (args, extra = {}) => spawnSync(process.execPath, [BIN, ...args], { env: { ...env, ...extra }, encoding: 'utf8' }).stdout.trim();
  run(['init']);
  const id = run(['identity']);
  const blob = run(['identity', 'export']);
  assert.match(id, /^[0-9a-f]{16} \(porter\)$/);
  assert.equal(run(['identity'], { SWARM_HOME: path.join(tmp, 'empty'), SWARM_IDENTITY: blob }), id);
});

test('path confinement survives symlinks', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-paths-'));
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-outside-'));
  fs.writeFileSync(path.join(outside, 'secret'), 's');
  fs.symlinkSync(outside, path.join(root, 'link'));
  fs.mkdirSync(path.join(root, 'src'));
  assert.equal(resolveInside(root, 'src/new/file.mjs').rel, 'src/new/file.mjs');
  assert.equal(resolveInside(root, './src/../src/a').rel, 'src/a');
  assert.throws(() => resolveInside(root, 'link/secret'), /leaves the repository/);
  assert.throws(() => resolveInside(root, 'link/new-file'), /leaves the repository/);
  assert.throws(() => resolveInside(root, 'src/../../x'), /leaves the repository/);
  assert.throws(() => resolveInside(root, 'a/.git/hooks/pre-commit'), /\.git/);
  assert.throws(() => resolveInside(root, ''), /required/);
});

test('swarm_invite provides steps and drafts, never an unattended action', async () => {
  const c = connect('invite', { SWARM_REPO: remote });
  const tools = (await c.request('tools/list')).result.tools;
  assert.equal(tools.find(t => t.name === 'swarm_invite').annotations.readOnlyHint, true);
  assert.equal(await c.call('swarm_invite', { scheduled: true }), null);
  const flow = await c.call('swarm_invite', { sources: ['Mail'] });
  assert.equal(flow.steps[1].id, 'permission');
  assert.equal(flow.steps[1].options.at(-1).label, 'None of these');
  assert.match(flow.instructions, /approval of the exact message/);
  assert.match(flow.message.body, /Demo/);
  const mail = await c.call('swarm_invite', { name: 'Kai', channel: 'email' });
  assert.match(mail.body, /^Hi Kai,/);
  assert.ok(mail.subject);
  c.close();
});

test('a change of chosen projects invalidates the previous invite briefing', async () => {
  const other = path.join(tmp, 'second-project');
  sh('git', ['clone', '-q', remote, other], tmp);
  const manifest = path.join(other, '.swarm/projects/demo/project.json');
  write(manifest, JSON.stringify({ ...JSON.parse(fs.readFileSync(manifest, 'utf8')), name: 'Second project' }));
  sh('git', ['commit', '-qam', 'Give the second project a distinct name'], other);

  const c = connect('invite-switch', { SWARM_REPO: '', GIT_ALLOW_PROTOCOL: 'file' });
  try {
    await c.call('swarm_choose', { repo: remote });
    const before = await c.call('swarm_brief', { probe_quota: false });
    assert.ok(before.projects.some(p => p.chosen && p.name === 'Demo'));
    assert.match((await c.call('swarm_invite')).message.body, /Demo/);

    await c.call('swarm_choose', { repo: other });
    await c.call('swarm_choose', { repo: remote, remove: true });
    const draft = await c.call('swarm_invite', { name: 'Kai', channel: 'text' });
    assert.match(draft.body, /Second project/);
    assert.doesNotMatch(draft.body, /Demo/);
  } finally {
    c.close();
  }
});

test('connector stops equivalent repairs and filters the next offer after restart', async () => {
  const seed = path.join(tmp, 'retry-seed');
  const repo = path.join(tmp, 'retry.git');
  // A plain check on purpose: Node 23 and later print it in their default format, which verification reads too.
  write(path.join(seed, '.swarm/projects/retry/project.json'),JSON.stringify({
    name:'Retry',paths:['src/**'],protect:['check.mjs'],verify:[{name:'assertions',run:'node --test check.mjs'}],
  }));
  for (const id of ['first','second']) {
    write(path.join(seed,'.swarm/projects/retry/tasks',id+'.md'),'---\ntitle: '+id+'\n---\nImplement a change.\n');
  }
  write(path.join(seed,'src/value.mjs'),'export const value = 1;\n');
  write(path.join(seed,'check.mjs'),[
    "import test from 'node:test';",
    "import assert from 'node:assert/strict';",
    "import {value} from './src/value.mjs';",
    "test('preserve one',()=>assert.equal(value,1));",
  ].join('\n'));
  sh('git',['init','-q','-b','main'],seed);
  sh('git',['add','-A'],seed);
  sh('git',['commit','-qm','base'],seed);
  sh('git',['clone','-q','--bare',seed,repo],tmp);
  const host = connect('retry-home');
  const {session} = await host.call('swarm_begin',{repo,task:'retry/first'});
  assert.ok(session);
  await host.call('swarm_write',{session,path:'src/value.mjs',content:'export const value = 0;\n'});
  const first = await host.call('swarm_finish',{session,summary:'first'});
  assert.equal(first.final,false,JSON.stringify(first));
  const repeat = await host.call('swarm_finish',{session,summary:'retry'});
  assert.equal(repeat.parked,true,JSON.stringify(repeat));
  assert.equal(repeat.final,true);
  host.close();
  const resumed = connect('retry-home');
  const state = await resumed.call('swarm_tasks',{repo});
  assert.equal(state.tasks.find(r=>r.task==='retry/first').state,'parked');
  const brief = await resumed.call('swarm_brief',{repo,probe_quota:false});
  assert.equal(brief.next.task,'retry/second');
  assert.equal(sh('git',['for-each-ref','refs/swarm/claims','refs/heads/swarm'],repo),'');
  resumed.close();
});
