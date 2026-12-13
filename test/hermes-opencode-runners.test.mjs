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

test('the Hermes runner passes the prompt on stdin and takes the cost from the usage file', async (t) => {
  // The volunteer's Hermes home: Swarm copies only what a run needs into a private one.
  const source = fs.mkdtempSync(path.join(os.tmpdir(), 'hermes-home-'));
  t.after(() => fs.rmSync(source, { recursive: true, force: true }));
  fs.writeFileSync(path.join(source, '.env'), 'OPENROUTER_API_KEY=k\nTELEGRAM_BOT_TOKEN=t\nSLACK_BOT_TOKEN=s\n');
  fs.writeFileSync(path.join(source, 'auth.json'), 'login v1');
  fs.writeFileSync(path.join(source, 'config.yaml'), 'platforms: {telegram: {enabled: true}}');
  fs.writeFileSync(path.join(source, 'gateway.lock'), 'a running gateway');
  fs.mkdirSync(path.join(source, 'sessions'));
  const log = path.join(source, 'calls.log');
  const saved = { home: process.env.HERMES_HOME, url: process.env.HERMES_TUI_GATEWAY_URL, log: process.env.STUB_LOG };
  Object.assign(process.env, { HERMES_HOME: source, HERMES_TUI_GATEWAY_URL: 'ws://127.0.0.1:1', STUB_LOG: log });
  t.after(() => {
    for (const [k, v] of [['HERMES_HOME', saved.home], ['HERMES_TUI_GATEWAY_URL', saved.url], ['STUB_LOG', saved.log]]) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });
  const warnings = t.mock.method(console, 'error', () => {});
  stub(t, 'hermes', `
src="$(dirname "$STUB_LOG")"
echo "$1 $HERMES_HOME" >> "$STUB_LOG"
if [ "$1" = config ]; then
  test "$HERMES_HOME" = "$src" && test "$2 $4 $5" = "get --json --raw" || exit 5
  [ "$3" = model ] && echo '{"default":"p/m","provider":"openrouter"}' && exit 0
  echo "Config key not set: $3"; exit 1
fi
if [ "$1" = gateway ]; then test "$2 $3" = "stop -y" || exit 5; exit 0; fi
test -z "$HERMES_TUI_GATEWAY_URL" || exit 4
case "$HERMES_HOME" in "$PWD"*|"$src") exit 3;; esac
test "$(ls -A "$HERMES_HOME" | sort | tr '\\n' ' ')" = ".env auth.json config.yaml " || exit 2
test -z "$(find "$HERMES_HOME" -type f -perm +077)" && test -z "$(find "$HERMES_HOME" -maxdepth 0 -perm +077)" || exit 1
n=$(ls "$src" | grep -c '^seen-')
mkdir "$src/seen-$n" && cp "$HERMES_HOME/.env" "$HERMES_HOME/config.yaml" "$HERMES_HOME/auth.json" "$src/seen-$n/"
# Hermes refreshes the login; in the read-only run the volunteer's own Hermes refreshes it too.
echo "login v2-$n" > "$HERMES_HOME/auth.json"
[ -n "$READ_ONLY" ] && echo "login theirs" > "$src/auth.json"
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
  // Only the provider key, the model section, every platform off, and the login.
  const seen = (n, f) => fs.readFileSync(path.join(source, `seen-${n}`, f), 'utf8');
  assert.equal(seen(0, '.env'), 'OPENROUTER_API_KEY=k\n');
  const config = JSON.parse(seen(0, 'config.yaml'));
  assert.deepEqual(config.model, { default: 'p/m', provider: 'openrouter' });
  for (const p of ['telegram', 'slack', 'discord', 'whatsapp', 'api_server', 'webhook']) assert.deepEqual(config.platforms[p], { enabled: false }, p);
  assert.equal(seen(0, 'auth.json'), 'login v1');
  // The refreshed login goes back, owner-only, because the volunteer's was unchanged.
  assert.equal(fs.readFileSync(path.join(source, 'auth.json'), 'utf8'), 'login v2-0\n');
  assert.equal(fs.statSync(path.join(source, 'auth.json')).mode & 0o777, 0o600);
  assert.equal(warnings.mock.callCount(), 0);
  process.env.READ_ONLY = '1';
  t.after(() => delete process.env.READ_ONLY);
  const review = await hermes.runAgent({ cwd: work, prompt: 'Read the task', timeoutMs: 10_000, readOnly: true });
  assert.equal(review.ok, true, review.error + review.transcript);
  // Both changed: the volunteer's login stays, and they are told.
  assert.equal(fs.readFileSync(path.join(source, 'auth.json'), 'utf8'), 'login theirs\n');
  assert.equal(warnings.mock.callCount(), 1);
  assert.match(warnings.mock.calls[0].arguments[0], /auth\.json also changed.*hermes auth/);
  // Each attempt: its own home, then that home's gateway is stopped and the home removed.
  const calls = fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => l.split(' ')).filter(([cmd]) => cmd !== 'config');
  assert.deepEqual(calls.map(([cmd]) => cmd), ['--usage-file', 'gateway', '--usage-file', 'gateway']);
  assert.equal(calls[0][1], calls[1][1]);
  assert.equal(calls[2][1], calls[3][1]);
  assert.notEqual(calls[0][1], calls[2][1]);
  for (const [, home] of calls) assert.equal(fs.existsSync(home), false, 'the private home is removed');
  assert.deepEqual(fs.readdirSync(work), [], 'nothing lands in the clone');
  assert.deepEqual(fs.readdirSync(source).filter((f) => f.startsWith('.auth')), [], 'no temp file is left beside auth.json');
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
  assert.ok(Object.values(config.platforms).every((p) => p.enabled === false));
  assert.ok(Object.keys(config.platforms).length >= 25);
});

test('a refreshed Hermes login returns only over an unchanged auth.json', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hermes-auth-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const source = path.join(dir, 'source');
  const home = path.join(dir, 'home');
  fs.mkdirSync(source);
  fs.mkdirSync(home);
  const put = (d, text) => fs.writeFileSync(path.join(d, 'auth.json'), text);
  const theirs = () => fs.readFileSync(path.join(source, 'auth.json'), 'utf8');
  const auth = Buffer.from('v1');
  put(source, 'v1');
  put(home, 'v1');
  assert.equal(hermes.returnAuth({ home, source, auth }), 'unchanged');
  put(home, 'v2');
  put(source, 'v1b');
  assert.equal(hermes.returnAuth({ home, source, auth }), 'conflict');
  assert.equal(theirs(), 'v1b');
  put(source, 'v1');
  fs.chmodSync(path.join(source, 'auth.json'), 0o644);
  assert.equal(hermes.returnAuth({ home, source, auth }), 'written');
  assert.equal(theirs(), 'v2');
  assert.equal(fs.statSync(path.join(source, 'auth.json')).mode & 0o777, 0o600);
  assert.equal(hermes.returnAuth({ home, source, auth: null }), 'unchanged', 'nothing was copied, nothing goes back');
});

test('the Hermes notice says what each attempt costs to prepare', () => {
  assert.match(quotaUnknown(hermes), /40 seconds and 400 MB/);
  assert.doesNotMatch(quotaUnknown(opencode), /400 MB/);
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
while [ $i -lt 50 ]; do
  printf '{"type":"step_fin'; sleep 0.02
  printf 'ish","part":{"tokens":{"input":1,"output":1},"cost":0.4}}\\n'
  i=$((i+1)); sleep 0.02
done`);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'opencode-work-'));
  t.after(() => fs.rmSync(work, { recursive: true, force: true }));
  const res = await opencode.runAgent({ cwd: work, prompt: '--looks like an option', budgetUsd: 1, timeoutMs: 10_000 });
  assert.equal(res.ok, false);
  assert.match(res.error, /budget/);
  assert.ok(res.usage.costUsd >= 1 && res.usage.costUsd < 2, String(res.usage.costUsd));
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
