import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as hermes from '../src/runners/hermes.mjs';
import * as opencode from '../src/runners/opencode.mjs';
import { agentNames, guidedNames, getRunner } from '../src/runners/index.mjs';
import { quotaUnknown } from '../src/cli.mjs';
import { checkIns } from '../site/live.mjs';
import { targetCommand, runnerLabels } from '../site/target-command.mjs';

const lines = (...events) => events.map((e) => JSON.stringify(e)).join('\n') + '\n';

// A stub CLI on PATH: prints `out`, then runs `then` (shell) in the work directory.
function stub(t, name, script) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'runner-stub-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, name), `#!/bin/sh\n${script}\n`, { mode: 0o755 });
  const saved = process.env.PATH;
  process.env.PATH = dir + ':' + saved;
  t.after(() => (process.env.PATH = saved));
  return dir;
}

test('every agent CLI comes from one registry; Hermes is held from guided starts by a capability', () => {
  assert.deepEqual(agentNames, ['claude', 'codex', 'hermes', 'opencode']);
  assert.deepEqual(guidedNames, ['claude', 'codex', 'opencode']);
  assert.deepEqual(Object.keys(runnerLabels), guidedNames, 'the site offers the same runners as first and connect');
  assert.deepEqual(agentNames.filter((n) => getRunner(n).quota === 'none'), ['hermes', 'opencode']);
  assert.deepEqual(agentNames.filter((n) => getRunner(n).stopsAtBudget), ['opencode']);
  assert.throws(() => getRunner('toString'), /Unknown runner/);
  for (const n of guidedNames) assert.ok(targetCommand({ repo: 'o/r', ref: 'p/t', runner: n }));
  for (const n of ['hermes', 'other']) assert.equal(targetCommand({ repo: 'o/r', ref: 'p/t', runner: n }), null);
});

test('the first-contribution notice says plainly what limits a run whose quota Swarm cannot read', () => {
  assert.match(quotaUnknown(opencode), /can't read opencode's quota.*stops it at \$3\.00/);
  assert.match(quotaUnknown(opencode, { budgetUsd: 2 }), /stops it at \$2\.00/);
  assert.match(quotaUnknown(hermes), /can't read hermes's quota.*30 minutes, not a dollar amount/);
});

test('Hermes runs with file tools only and reads its stream and usage report', () => {
  const args = hermes.buildArgs({ model: 'm', effort: 'high', usageFile: '/tmp/u.json' });
  assert.deepEqual(args.slice(0, 3), ['--usage-file', '/tmp/u.json', 'chat']);
  assert.equal(args[args.indexOf('--toolsets') + 1], 'file');
  assert.ok(args.includes('--ignore-rules') && !args.includes('--yolo'));
  const done = hermes.parseStream(lines(
    { type: 'system', subtype: 'init', model: '' },
    { type: 'tool_use', name: 'write_file', input: { path: 'a' } },
    { type: 'text', text: 'Changed ' }, { type: 'text', text: 'a.' },
    { type: 'result', exit_code: 0, text: 'Changed a.', tokens: { input: 10, output: 5, cache_read: 2, cache_write: 1 }, duration_ms: 900 },
  ));
  assert.equal(done.ok, true);
  assert.equal(done.started, true);
  assert.equal(done.summary, 'Changed a.');
  assert.deepEqual([done.usage.inputTokens, done.usage.outputTokens, done.usage.turns], [13, 5, 1]);
  hermes.applyUsageReport(done, { model: 'x/y', estimated_cost_usd: 0.01, total_including_auxiliary: { estimated_cost_usd: 0.012 } });
  assert.deepEqual([done.model, done.usage.costUsd, done.usage.costEstimated], ['x/y', 0.012, true]);
  // An expired key: Hermes answers with a result and no tokens. That is a setup problem, not the task's.
  const refused = hermes.parseStream(lines({ type: 'system', subtype: 'init', model: '' }, { type: 'result', exit_code: 1, text: 'key rejected', error: 'HTTP 401: API key expired.', tokens: {} }));
  assert.deepEqual([refused.ok, refused.started, refused.error], [false, false, 'HTTP 401: API key expired.']);
  assert.equal(hermes.applyUsageReport(refused, { api_calls: 1, estimated_cost_usd: null }).usage.costUsd, null);
});

test('Hermes may write only in the clone, or nowhere useful when read-only', () => {
  const env = hermes.buildEnv({ cwd: '/work/clone', emptyDir: '/tmp/empty' }, { PATH: '/bin' });
  assert.deepEqual(env, { PATH: '/bin', HERMES_WRITE_SAFE_ROOT: '/work/clone', HERMES_ENABLE_PROJECT_PLUGINS: '0' });
  assert.equal(hermes.buildEnv({ cwd: '/work/clone', readOnly: true, emptyDir: '/tmp/empty' }, {}).HERMES_WRITE_SAFE_ROOT, '/tmp/empty');
  const own = hermes.buildEnv({ cwd: '/c', emptyDir: '/e', home: '/tmp/h' }, { HERMES_HOME: '/u/.hermes', HERMES_TUI_GATEWAY_URL: 'ws://x' });
  assert.equal(own.HERMES_HOME, '/tmp/h');
  assert.ok(!('HERMES_TUI_GATEWAY_URL' in own), 'an explicit gateway URL would skip the private home');
});

// Point HERMES_HOME (and the stub's helpers) at a fake Hermes root for one test.
function fakeRoot(t, extra = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hermes-root-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const vars = { HERMES_HOME: root, STUB_LOG: path.join(root, 'calls.log'), ...extra };
  const saved = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]));
  Object.assign(process.env, vars);
  t.after(() => {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });
  return root;
}

test('the Hermes runner passes the prompt on stdin and takes the cost from the usage file', async (t) => {
  // The volunteer's Hermes root: each attempt runs as a fresh standalone profile under it.
  const root = fakeRoot(t, { HERMES_TUI_GATEWAY_URL: 'ws://127.0.0.1:1' });
  fs.writeFileSync(path.join(root, '.env'), 'OPENROUTER_API_KEY=k\nTELEGRAM_BOT_TOKEN=t\nSLACK_BOT_TOKEN=s\n');
  fs.writeFileSync(path.join(root, 'auth.json'), 'login');
  fs.writeFileSync(path.join(root, 'config.yaml'), 'platforms: {telegram: {enabled: true}}');
  stub(t, 'hermes', `
root="$(dirname "$STUB_LOG")"
echo "$1 $HERMES_HOME" >> "$STUB_LOG"
if [ "$1" = config ]; then
  test "$HERMES_HOME" = "$root" && test "$HERMES_GATEWAY_PROFILE_PIN" = 1 && test "$2 $4 $5" = "get --json --raw" || exit 5
  [ "$3" = model ] && echo '{"default":"p/m","provider":"openrouter","api_key":"sk-inline"}' && exit 0
  echo "Config key not set: $3"; exit 1
fi
if [ "$1" = gateway ]; then test "$2 $3" = "stop -y" || exit 5; exit 0; fi
test -z "$HERMES_TUI_GATEWAY_URL" || exit 4
case "$HERMES_HOME" in "$root"/profiles/swarm-attempt-????????????) ;; *) exit 3;; esac
test "$(ls -A "$HERMES_HOME" | sort | tr '\\n' ' ')" = ".env config.yaml " || exit 2
node -e 'for (const f of process.argv.slice(1)) if (require("fs").statSync(f).mode & 0o077) process.exit(1)' "$HERMES_HOME" "$HERMES_HOME/.env" "$HERMES_HOME/config.yaml" || exit 1
n=$(ls "$root" | grep -c '^seen-')
mkdir "$root/seen-$n" && cp "$HERMES_HOME/.env" "$HERMES_HOME/config.yaml" "$root/seen-$n/"
while [ "$#" -gt 0 ]; do [ "$1" = --usage-file ] && usage="$2"; shift; done
test "$HERMES_ENABLE_PROJECT_PLUGINS" = 0 || exit 9
if [ -n "$READ_ONLY" ]; then
  test "$HERMES_WRITE_SAFE_ROOT" != "$PWD" && test -d "$HERMES_WRITE_SAFE_ROOT" && test -z "$(ls -A "$HERMES_WRITE_SAFE_ROOT")" || exit 7
else
  test "$HERMES_WRITE_SAFE_ROOT" -ef "$PWD" || exit 6
fi
grep -q 'the task' || exit 8
echo '{"model":"p/m","estimated_cost_usd":0.25}' > "$usage"
echo '{"type":"tool_use","name":"patch"}'
echo '{"type":"result","exit_code":0,"text":"done","tokens":{"input":3,"output":2}}'`);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'hermes-work-'));
  t.after(() => fs.rmSync(work, { recursive: true, force: true }));
  const res = await hermes.runAgent({ cwd: work, prompt: 'Do the task', timeoutMs: 10_000 });
  assert.equal(res.ok, true, res.error + res.transcript);
  assert.deepEqual([res.runner, res.model, res.usage.costUsd, res.summary], ['hermes', 'p/m', 0.25, 'done']);
  // Only the provider key, and a config with the model, every platform off and standalone.
  const seen = (f) => fs.readFileSync(path.join(root, 'seen-0', f), 'utf8');
  // The inline key moves to the guarded .env; config.yaml only names it.
  assert.equal(seen('.env'), 'OPENROUTER_API_KEY=k\nSWARM_HERMES_SECRET_1="sk-inline"\n');
  const config = JSON.parse(seen('config.yaml'));
  assert.deepEqual(config.model, { default: 'p/m', provider: 'openrouter', api_key: '${SWARM_HERMES_SECRET_1}' });
  assert.doesNotMatch(seen('config.yaml'), /sk-inline/);
  assert.deepEqual(config.gateway, { standalone: true });
  for (const p of ['telegram', 'slack', 'discord', 'whatsapp', 'api_server', 'webhook']) assert.deepEqual(config.platforms[p], { enabled: false }, p);
  process.env.READ_ONLY = '1';
  t.after(() => delete process.env.READ_ONLY);
  const review = await hermes.runAgent({ cwd: work, prompt: 'Read the task', timeoutMs: 10_000, readOnly: true });
  assert.equal(review.ok, true, review.error + review.transcript);
  // Each attempt: its own profile, then that profile's gateway is stopped and the profile removed.
  const calls = fs.readFileSync(path.join(root, 'calls.log'), 'utf8').trim().split('\n').map((l) => l.split(' ')).filter(([cmd]) => cmd !== 'config');
  assert.deepEqual(calls.map(([cmd]) => cmd), ['--usage-file', 'gateway', '--usage-file', 'gateway']);
  assert.equal(calls[0][1], calls[1][1]);
  assert.equal(calls[2][1], calls[3][1]);
  assert.notEqual(calls[0][1], calls[2][1]);
  assert.deepEqual(fs.readdirSync(path.join(root, 'profiles')), [], 'the attempt profiles are removed');
  assert.deepEqual(fs.readdirSync(work), [], 'nothing lands in the clone');
  assert.equal(fs.readFileSync(path.join(root, 'auth.json'), 'utf8'), 'login', "the root's logins are left to Hermes");
});

test('a private Hermes home keeps provider credentials only and turns every platform off', () => {
  const env = hermes.providerEnv([
    '# comment', 'OPENROUTER_API_KEY=a', 'export OPENAI_BASE_URL=b', 'HF_TOKEN=c', 'CLAUDE_CODE_OAUTH_TOKEN=d',
    'TELEGRAM_BOT_TOKEN=x', 'DISCORD_BOT_TOKEN=x', 'SLACK_BOT_TOKEN=x', 'SLACK_APP_TOKEN=x', 'API_SERVER_KEY=x',
    'WEBHOOK_ENABLED=true', 'GATEWAY_RELAY_URL=x', 'EMAIL_PASSWORD=x', 'MATRIX_ACCESS_TOKEN=x', 'TWILIO_ACCOUNT_SID=x',
  ].join('\n'));
  assert.equal(env, 'OPENROUTER_API_KEY=a\nexport OPENAI_BASE_URL=b\nHF_TOKEN=c\nCLAUDE_CODE_OAUTH_TOKEN=d\n');
  assert.equal(hermes.providerEnv('TELEGRAM_BOT_TOKEN=x\n'), '');
  const config = JSON.parse(hermes.homeConfig({ model: { default: 'm' } }));
  assert.deepEqual(config.model, { default: 'm' });
  assert.deepEqual(config.gateway, { standalone: true });
  assert.ok(Object.values(config.platforms).every((p) => p.enabled === false));
  assert.ok(Object.keys(config.platforms).length >= 25);
});

test('Hermes runs only from its default profile', (t) => {
  const root = fakeRoot(t);
  assert.equal(hermes.hermesRoot({ HERMES_HOME: root }), root);
  assert.throws(() => hermes.hermesRoot({ HERMES_HOME: path.join(root, 'profiles', 'work') }), new RegExp(`profile "work".*HERMES_HOME=${root} set for that one command.*hermes profile use default`));
  fs.writeFileSync(path.join(root, 'active_profile'), 'default\n');
  assert.equal(hermes.hermesRoot({ HERMES_HOME: root }), root);
  // A sticky profile matters only when HERMES_HOME does not name the home.
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'hermes-user-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  t.mock.method(os, 'homedir', () => home);
  fs.mkdirSync(path.join(home, '.hermes'));
  assert.equal(hermes.hermesRoot({}), path.join(home, '.hermes'));
  fs.writeFileSync(path.join(home, '.hermes', 'active_profile'), 'work\n');
  assert.throws(() => hermes.hermesRoot({}), /profile "work"/);
  assert.equal(hermes.hermesRoot({ HERMES_HOME: path.join(home, '.hermes') }), path.join(home, '.hermes'), 'the one-command way out');
});

test('inline secrets in the Hermes config move to the guarded .env as references', () => {
  const { sections, env } = hermes.moveSecrets({
    model: { default: 'm', api_key: 'sk-1', base_url: 'https://x' },
    custom_providers: [{ name: 'c', apiKey: 'sk-2', token: '${ALREADY}' }],
    providers: { p: { password: 'pw "q"', retries: 3 } },
  });
  assert.deepEqual(sections, {
    model: { default: 'm', api_key: '${SWARM_HERMES_SECRET_1}', base_url: 'https://x' },
    custom_providers: [{ name: 'c', apiKey: '${SWARM_HERMES_SECRET_2}', token: '${ALREADY}' }],
    providers: { p: { password: '${SWARM_HERMES_SECRET_3}', retries: 3 } },
  });
  assert.equal(env, 'SWARM_HERMES_SECRET_1="sk-1"\nSWARM_HERMES_SECRET_2="sk-2"\nSWARM_HERMES_SECRET_3="pw \\"q\\""\n');
  assert.deepEqual(hermes.moveSecrets({ model: { default: 'm' } }), { sections: { model: { default: 'm' } }, env: '' });
});

test('a run killed more than a day ago leaves nothing behind on the next attempt', (t) => {
  const root = fakeRoot(t);
  stub(t, 'hermes', 'echo "$1 $2 $HERMES_HOME" >> "$STUB_LOG"');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hermes-tmp-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const day = 24 * 3600 * 1000;
  const make = (dir, age) => {
    fs.mkdirSync(dir, { recursive: true });
    const when = new Date(Date.now() - age);
    fs.utimesSync(dir, when, when);
    return dir;
  };
  const p = (n) => path.join(root, 'profiles', n);
  const oldAttempt = make(p('swarm-attempt-0123456789ab'), 2 * day);
  const keep = [make(p('swarm-attempt-abcdefabcdef'), 1000), make(p('work'), 2 * day), make(p('swarm-attempt-mine'), 2 * day),
    make(path.join(tmp, 'swarm-hermes-new'), 1000), make(path.join(tmp, 'other'), 2 * day)];
  const oldScratch = make(path.join(tmp, 'swarm-hermes-old'), 2 * day);
  // An old symlink with an attempt's name is not followed: its target keeps its gateway and files.
  const target = make(path.join(tmp, 'elsewhere'), 2 * day);
  const link = p('swarm-attempt-fedcba987654');
  fs.symlinkSync(target, link);
  const when = new Date(Date.now() - 2 * day);
  fs.lutimesSync(link, when, when);
  keep.push(link, target);
  assert.deepEqual(hermes.removeStale(root, Date.now(), process.env, tmp).sort(), [oldAttempt, oldScratch].sort());
  for (const d of keep) assert.ok(fs.existsSync(d), d);
  assert.equal(fs.readFileSync(process.env.STUB_LOG, 'utf8'), `gateway stop ${oldAttempt}\n`, 'its gateway is stopped first');
});

test("removing a profile waits for its own gateway, and never touches another process", async (t) => {
  const root = fakeRoot(t);
  // The stub's `gateway stop` asks the daemon to stop; the daemon exits a moment later.
  stub(t, 'hermes', '[ -n "$STOP_PID" ] && (sleep 0.3; kill "$STOP_PID") &\nexit 0');
  const { execFileSync } = await import('node:child_process');
  const alive = (pid) => {
    try {
      return process.kill(pid, 0);
    } catch {
      return false;
    }
  };
  // Like the real gateway, not this process's child (a child would linger as a zombie).
  const daemon = (home, owner = home) => {
    const pid = Number(execFileSync('sh', ['-c', 'sleep 30 >/dev/null 2>&1 & echo $!']).toString());
    t.after(() => alive(pid) && process.kill(pid, 'SIGKILL'));
    fs.mkdirSync(home, { recursive: true });
    fs.writeFileSync(path.join(home, 'gateway.pid'), JSON.stringify({ pid, hermes_home: owner }));
    return pid;
  };
  const home = path.join(root, 'profiles', 'swarm-attempt-0123456789ab');
  const own = daemon(home);
  process.env.STOP_PID = String(own);
  t.after(() => delete process.env.STOP_PID);
  const started = Date.now();
  hermes.removeProfile(home);
  assert.equal(alive(own), false);
  assert.ok(Date.now() - started < 10_000, 'it waited for the exit, not the 15s limit');
  assert.equal(fs.existsSync(home), false);
  // A pid file naming another home is not this profile's gateway: it is left alone.
  delete process.env.STOP_PID;
  const other = path.join(root, 'profiles', 'swarm-attempt-abcdefabcdef');
  const foreign = daemon(other, root);
  hermes.removeProfile(other);
  assert.equal(alive(foreign), true);
});

test('Hermes cleanup runs once, also when the process is signalled', async (t) => {
  let runs = 0;
  const finish = hermes.onceOnExit(() => runs++);
  finish();
  finish();
  assert.equal(runs, 1);
  assert.equal(process.listenerCount('SIGTERM'), 0);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hermes-signal-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const marker = path.join(dir, 'cleaned');
  const script = `import { onceOnExit } from ${JSON.stringify(new URL('../src/runners/hermes.mjs', import.meta.url).href)};
import fs from 'node:fs';
onceOnExit(() => fs.appendFileSync(${JSON.stringify(marker)}, 'x'));
setTimeout(() => {}, 10000);
process.kill(process.pid, 'SIGTERM');`;
  const { spawnSync } = await import('node:child_process');
  const res = spawnSync(process.execPath, ['--input-type=module', '-e', script], { timeout: 10_000 });
  assert.equal(res.signal, 'SIGTERM', 'the signal still ends the process');
  assert.equal(fs.readFileSync(marker, 'utf8'), 'x', 'cleanup ran exactly once');
});

test('OpenCode is denied the shell, the web and files outside the clone, and ignores the repository config', () => {
  const rules = opencode.permissions();
  assert.equal(Object.keys(rules)[0], '*');
  assert.equal(rules['*'], 'deny');
  for (const k of ['bash', 'webfetch', 'websearch', 'task', 'external_directory']) assert.equal(rules[k], 'deny', k);
  for (const k of ['read', 'grep', 'glob', 'list', 'edit']) assert.equal(rules[k], 'allow', k);
  assert.equal(opencode.permissions({ readOnly: true }).edit, 'deny');
  const env = opencode.buildEnv({}, { PATH: '/bin' });
  assert.equal(env.OPENCODE_DISABLE_PROJECT_CONFIG, '1');
  assert.deepEqual(JSON.parse(env.OPENCODE_PERMISSION), rules);
  const args = opencode.buildArgs({ cwd: '/w', model: 'a/b' });
  assert.ok(args.includes('--pure') && !args.includes('--auto'));
  assert.equal(args.at(-1), 'a/b', 'the prompt goes on stdin, never on the command line');
});

test('OpenCode usage adds up its steps, and an error before any step is a setup problem', () => {
  const step = (cost) => ({ type: 'step_finish', part: { tokens: { input: 100, output: 10, reasoning: 5, cache: { read: 50, write: 0 } }, cost } });
  const done = opencode.parseStream(lines(
    { type: 'step_start', part: {} }, { type: 'tool_use', part: { tool: 'edit' } }, step(0.02),
    { type: 'text', part: { text: 'Done.' } }, step(0.03),
  ));
  assert.equal(done.ok, true);
  assert.equal(done.summary, 'Done.');
  assert.deepEqual([done.usage.inputTokens, done.usage.outputTokens, done.usage.turns], [300, 30, 1]);
  assert.ok(Math.abs(done.usage.costUsd - 0.05) < 1e-9);
  const refused = opencode.parseStream(lines({ type: 'error', error: { name: 'ProviderAuthError', data: { message: 'No API key' } } }));
  assert.deepEqual([refused.ok, refused.started, refused.error], [false, false, 'No API key']);
});

test('Swarm stops OpenCode once its reported cost reaches the budget, even when events split across reads', async (t) => {
  stub(t, 'opencode', `
test "$OPENCODE_DISABLE_PROJECT_CONFIG" = 1 || exit 9
grep -q '^--looks like an option' || exit 8
i=0
while [ $i -lt 3 ]; do
  printf '{"type":"step_fin'; sleep 0.02
  printf 'ish","part":{"tokens":{"input":1,"output":1},"cost":0.4}}\\n'
  i=$((i+1)); sleep 0.02
done
# Past the budget: wait to be stopped. A loop that kept printing would add cost whenever the test process stalls.
exec sleep 30`);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'opencode-work-'));
  t.after(() => fs.rmSync(work, { recursive: true, force: true }));
  const res = await opencode.runAgent({ cwd: work, prompt: '--looks like an option', budgetUsd: 1, timeoutMs: 10_000 });
  assert.equal(res.ok, false);
  assert.match(res.error, /budget/);
  assert.ok(Math.abs(res.usage.costUsd - 1.2) < 1e-9, String(res.usage.costUsd));
  const unbounded = await opencode.runAgent({ cwd: work, prompt: 'x', budgetUsd: 0, timeoutMs: 10_000 });
  assert.deepEqual([unbounded.ok, unbounded.started], [false, false]);
  assert.match(unbounded.error, /budget above \$0/);
});

test('public check-ins accept the new agents', () => {
  const now = Date.parse('2026-12-13T12:00:00Z');
  const body = (agent) => `Swarm active core ${agent} coding 2026-12-13T11:59:00.000Z`;
  const rows = checkIns(['hermes', 'opencode'].map((agent, i) => ({
    id: i + 1, issue_url: 'https://api.github.com/repos/serg1210/swarm/issues/120', user: { login: 'me' },
    body: body(agent), created_at: '2026-12-13T11:59:00Z',
  })), now);
  assert.deepEqual(rows.map((r) => r.status).sort(), ['Hermes · coding', 'OpenCode · coding']);
});
