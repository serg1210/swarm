import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as hermes from '../src/runners/hermes.mjs';
import * as opencode from '../src/runners/opencode.mjs';
import { agentNames, getRunner } from '../src/runners/index.mjs';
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

test('every agent CLI comes from one registry, and only Hermes and OpenCode skip the quota windows', () => {
  assert.deepEqual(agentNames, ['claude', 'codex', 'hermes', 'opencode']);
  assert.deepEqual(Object.keys(runnerLabels), agentNames, 'the site lists the same runners as the CLI');
  assert.deepEqual(agentNames.filter((n) => getRunner(n).quota === 'none'), ['hermes', 'opencode']);
  assert.throws(() => getRunner('toString'), /Unknown runner/);
  for (const n of agentNames) assert.ok(targetCommand({ repo: 'o/r', ref: 'p/t', runner: n }));
  assert.equal(targetCommand({ repo: 'o/r', ref: 'p/t', runner: 'other' }), null);
});

test('the first-contribution notice says plainly what limits a run whose quota Swarm cannot read', () => {
  const opts = { budgetUsd: 3, timeoutMinutes: 30 };
  assert.match(quotaUnknown(opencode, opts), /can't read opencode's quota.*stops it at \$3\.00/);
  assert.match(quotaUnknown(hermes, opts), /can't read hermes's quota.*30 minutes, not a dollar amount/);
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

test('the Hermes runner passes the prompt on stdin and takes the cost from the usage file', async (t) => {
  stub(t, 'hermes', `
while [ "$#" -gt 0 ]; do [ "$1" = --usage-file ] && usage="$2"; shift; done
test "$HERMES_ENABLE_PROJECT_PLUGINS" = 0 || exit 9
grep -q 'the task' || exit 8
echo '{"model":"p/m","estimated_cost_usd":0.25}' > "$usage"
echo '{"type":"tool_use","name":"patch"}'
echo '{"type":"result","exit_code":0,"text":"done","tokens":{"input":3,"output":2}}'`);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'hermes-work-'));
  t.after(() => fs.rmSync(work, { recursive: true, force: true }));
  const res = await hermes.runAgent({ cwd: work, prompt: 'Do the task', timeoutMs: 10_000 });
  assert.equal(res.ok, true, res.error);
  assert.deepEqual([res.runner, res.model, res.usage.costUsd, res.summary], ['hermes', 'p/m', 0.25, 'done']);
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
  const args = opencode.buildArgs({ cwd: '/w', prompt: 'p', model: 'a/b' });
  assert.ok(args.includes('--pure') && !args.includes('--auto'));
  assert.equal(args.at(-1), 'p');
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

test('Swarm stops OpenCode once its reported cost reaches the budget', async (t) => {
  stub(t, 'opencode', `
test "$OPENCODE_DISABLE_PROJECT_CONFIG" = 1 || exit 9
i=0
while [ $i -lt 50 ]; do
  echo '{"type":"step_finish","part":{"tokens":{"input":1,"output":1},"cost":0.4}}'
  i=$((i+1)); sleep 0.05
done`);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'opencode-work-'));
  t.after(() => fs.rmSync(work, { recursive: true, force: true }));
  const res = await opencode.runAgent({ cwd: work, prompt: 'x', budgetUsd: 1, timeoutMs: 10_000 });
  assert.equal(res.ok, false);
  assert.match(res.error, /budget/);
  assert.ok(res.usage.costUsd >= 1 && res.usage.costUsd < 2, String(res.usage.costUsd));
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
