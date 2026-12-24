// An installed agent CLI that is signed out starts no agent. Swarm asks each CLI, at no cost, and
// never offers or picks one that says so. Stub CLIs on PATH stand in for the real ones.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'swarm.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-login-')));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
process.env.SWARM_HOME = path.join(tmp, 'home');

// What each stub answers is chosen per call through FAKE_CLAUDE and FAKE_CODEX. Shell builtins only.
const bin = path.join(tmp, 'bin');
fs.mkdirSync(bin);
const stub = (name, body) => fs.writeFileSync(path.join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
stub('claude', `case "$FAKE_CLAUDE" in
  in) echo '{"loggedIn": true, "authMethod": "claude.ai"}';;
  out) echo '{"loggedIn": false, "authMethod": "none"}'; exit 1;;
  odd) echo '{"authMethod": "none"}';;
  *) echo 'unknown command: auth'; exit 2;;
esac`);
stub('codex', `case "$FAKE_CODEX" in
  in) echo 'Logged in using ChatGPT';;
  out) echo 'Not logged in' >&2; exit 1;;
  *) exit 2;;
esac`);
const env = (extra) => ({ PATH: bin, ...extra });

const claude = await import('../src/runners/claude.mjs');
const codex = await import('../src/runners/codex.mjs');
const { runnerLogins, splitLogins, loginChecks, signInHint } = await import('../src/runners/index.mjs');
const { pickRunner } = await import('../src/cli.mjs');

test('a CLI is signed out only when it says so; anything else leaves it usable', async () => {
  assert.equal(await claude.loggedIn(env({ FAKE_CLAUDE: 'in' })), true);
  assert.equal(await claude.loggedIn(env({ FAKE_CLAUDE: 'out' })), false);
  assert.equal(await claude.loggedIn(env({ FAKE_CLAUDE: 'odd' })), null);
  assert.equal(await claude.loggedIn(env({ FAKE_CLAUDE: 'old' })), null);
  assert.equal(await codex.loggedIn(env({ FAKE_CODEX: 'in' })), true);
  assert.equal(await codex.loggedIn(env({ FAKE_CODEX: 'out' })), false);
  assert.equal(await codex.loggedIn(env({ FAKE_CODEX: 'old' })), null);
  // A key or cloud credentials in the environment work whatever the CLI's own login says.
  for (const key of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX']) {
    assert.equal(await claude.loggedIn(env({ FAKE_CLAUDE: 'out', [key]: '1' })), null, key);
  }
  assert.equal(await codex.loggedIn(env({ FAKE_CODEX: 'out', OPENAI_API_KEY: 'k' })), null);
  assert.equal(await codex.loggedIn(env({ FAKE_CODEX: 'out', CODEX_API_KEY: 'k' })), null);
  // A cloud session is never called signed out: its login may not be visible to a child process.
  assert.equal(await claude.loggedIn(env({ FAKE_CLAUDE: 'out', CLAUDE_CODE_REMOTE: 'true' })), null);
  assert.equal(await claude.loggedIn(env({ FAKE_CLAUDE: 'out', CLAUDE_CODE_REMOTE: 'false' })), false);
});

test('signed-out CLIs are named with their fix, and only they are held back', () => {
  const logins = [{ name: 'claude', loggedIn: false, fix: 'claude auth login' }, { name: 'codex', loggedIn: true }, { name: 'hermes', loggedIn: null }];
  assert.deepEqual(splitLogins(logins), { usable: ['codex', 'hermes'], signedOut: [{ name: 'claude', fix: 'claude auth login' }] });
  assert.deepEqual(splitLogins([]), { usable: [], signedOut: [] });
  assert.equal(signInHint(splitLogins(logins).signedOut), ' claude is signed out: run claude auth login.');
  assert.equal(signInHint([]), '');
});

test('doctor fails over a signed-out CLI only when nothing else can do the work', () => {
  const out = { name: 'claude', loggedIn: false, fix: 'claude auth login' };
  // Something else can run: one passing line, which still names the sign-in.
  assert.deepEqual(loginChecks([out, { name: 'codex', loggedIn: true }]), [{ ok: true, label: 'agent CLI: codex', detail: 'claude is signed out: run claude auth login.' }]);
  assert.deepEqual(loginChecks([out]), [{ ok: false, label: 'agent CLI: claude is signed out', detail: 'run: claude auth login' }]);
  assert.deepEqual(loginChecks([]).map((c) => [c.ok, c.label]), [[false, 'agent CLI: none']]);
  assert.match(loginChecks([{ name: 'codex', loggedIn: null }])[0].detail, /signed in with your own plan or key$/);
});

// From here the process itself sees the stubs and the system directories (where `which` lives and no
// agent CLI does), so exactly claude and codex are "installed".
const real = { PATH: process.env.PATH };
const machine = (claudeSays, codexSays) => Object.assign(process.env, { PATH: `${bin}:/usr/bin:/bin`, FAKE_CLAUDE: claudeSays, FAKE_CODEX: codexSays });
test.after(() => Object.assign(process.env, real));

test('with no runner named, a run takes the first CLI that can work', async () => {
  for (const key of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'OPENAI_API_KEY', 'CODEX_API_KEY', 'CLAUDE_CODE_REMOTE']) delete process.env[key];
  machine('out', 'in');
  assert.deepEqual(await runnerLogins(), [{ name: 'claude', loggedIn: false, fix: 'claude auth login' }, { name: 'codex', loggedIn: true }]);
  assert.equal((await pickRunner({}, {}, 'info')).name, 'codex');
  // A runner the volunteer named is theirs to choose: it is kept, and the run reports why it could not start.
  assert.equal((await pickRunner({ runner: 'claude' }, {}, 'info')).name, 'claude');
  assert.equal((await pickRunner({}, { runner: 'claude' }, 'info')).name, 'claude');
  machine('in', 'in');
  assert.equal((await pickRunner({}, {}, 'info')).name, 'claude');
  machine('old', 'out'); // a CLI too old to say is tried, as before
  assert.equal((await pickRunner({}, {}, 'info')).name, 'claude');
  machine('out', 'out');
  await assert.rejects(pickRunner({}, {}, 'info'), /claude and codex cannot start: signed out\. Run: claude auth login/);
});

test('a stand-in that cannot do the job still names the sign-in that would', async () => {
  // hermes joins the installed CLIs: Swarm cannot read its quota or stop it at an amount, so it never runs unattended.
  fs.writeFileSync(path.join(bin, 'hermes'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  machine('out', 'out');
  try {
    await assert.rejects(pickRunner({}, {}, 'unattended'), /does not run hermes unattended.* claude is signed out: run claude auth login\. codex is signed out: run codex login\.$/);
    await assert.rejects(pickRunner({}, {}, 'guided'), /hermes is not offered for first contributions yet.* claude is signed out: run claude auth login\./);
    // Named by the volunteer, hermes is their choice: no sign-in is suggested for a CLI they did not ask for.
    await assert.rejects(pickRunner({ runner: 'hermes' }, {}, 'unattended'), /does not run hermes unattended \(run, schedules, review, maintain, lint\) for now\.$/);
  } finally {
    fs.rmSync(path.join(bin, 'hermes'));
  }
});

test('doctor names a signed-out CLI and the command that fixes it', () => {
  // git and the shell from the system directories; the stubs come first, and no real agent CLI lives there.
  // CODEX_HOME and HOME are empty, so nothing of the developer's own setup is read.
  const doctor = (claudeSays, codexSays, extra = {}) => {
    const r = spawnSync(process.execPath, [BIN, 'doctor', '--json', '--repo', path.join(tmp, 'missing.git')], {
      env: { PATH: `${bin}:/usr/bin:/bin`, HOME: tmp, SWARM_HOME: fs.mkdtempSync(path.join(tmp, 'home-')), FAKE_CLAUDE: claudeSays, FAKE_CODEX: codexSays, ...extra }, encoding: 'utf8',
    });
    return JSON.parse(r.stdout).checks.filter((c) => c.label.startsWith('agent CLI')).map((c) => [c.ok, c.label, c.detail]);
  };
  // No line fails while something can run: a host told to stop at a failing line carries on.
  assert.deepEqual(doctor('out', 'in'), [[true, 'agent CLI: codex', 'claude is signed out: run claude auth login.']]);
  assert.deepEqual(doctor('out', 'out'), [[false, 'agent CLI: claude is signed out', 'run: claude auth login'], [false, 'agent CLI: codex is signed out', 'run: codex login']]);
  assert.deepEqual(doctor('in', 'in').map(([ok, label]) => [ok, label]), [[true, 'agent CLI: claude, codex']]);
  // In a cloud session the CLI is not started and its answer is not taken.
  assert.deepEqual(doctor('out', 'out', { CLAUDE_CODE_REMOTE: 'true' }).map(([ok, label]) => [ok, label]), [[true, 'agent CLI: claude']]);
});

test('the connector offers only CLIs that can work, and names the others with their fix', () => {
  // One request to the real connector over stdio; it answers and exits when its input ends.
  const status = (claudeSays, codexSays) => {
    const r = spawnSync(process.execPath, [BIN, 'mcp'], {
      input: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'swarm_status', arguments: {} } }) + '\n',
      env: { PATH: `${bin}:/usr/bin:/bin`, HOME: tmp, SWARM_HOME: fs.mkdtempSync(path.join(tmp, 'home-')), SWARM_REPO: path.join(tmp, 'missing.git'), SWARM_UNSAFE_NO_SANDBOX: '1', FAKE_CLAUDE: claudeSays, FAKE_CODEX: codexSays },
      encoding: 'utf8',
    });
    const out = JSON.parse(JSON.parse(r.stdout.trim().split('\n').at(-1)).result.content[0].text);
    return [out.agentCLIs, out.signedOut, out.recommendedMode];
  };
  // A tool that needs an agent refuses when none can start, and its error carries the fix.
  const refusal = (tool) => {
    const r = spawnSync(process.execPath, [BIN, 'mcp'], {
      input: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: {} } }) + '\n',
      env: { PATH: `${bin}:/usr/bin:/bin`, HOME: tmp, SWARM_HOME: fs.mkdtempSync(path.join(tmp, 'home-')), SWARM_REPO: path.join(tmp, 'missing.git'), SWARM_UNSAFE_NO_SANDBOX: '1', FAKE_CLAUDE: 'out', FAKE_CODEX: 'out' },
      encoding: 'utf8',
    });
    const { result } = JSON.parse(r.stdout.trim().split('\n').at(-1));
    assert.equal(result.isError, true, tool);
    return result.content[0].text;
  };
  for (const tool of ['swarm_donate', 'swarm_review', 'swarm_maintain']) {
    assert.match(refusal(tool), /installed and signed in.* claude is signed out: run claude auth login\. codex is signed out: run codex login\.$/, tool);
  }
  assert.deepEqual(status('out', 'in'), [['codex'], [{ name: 'claude', fix: 'claude auth login' }], 'delegate (swarm_donate)']);
  // Nothing can start an agent here: the host does the task itself through the file tools.
  assert.deepEqual(status('out', 'out'), [[], [{ name: 'claude', fix: 'claude auth login' }, { name: 'codex', fix: 'codex login' }], 'connector (swarm_begin)']);
  assert.deepEqual(status('in', 'in'), [['claude', 'codex'], undefined, 'delegate (swarm_donate)']);
});
