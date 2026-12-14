import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { guidedQuotaDecision, quotaDecision } from '../src/cli.mjs';

const now = new Date('2026-12-10T12:00:00Z');
const windowAt = (utilization = 0.1, hours = 1) => ({
  utilization, resetsAt: new Date(+now + hours * 3_600_000).toISOString(),
});
const both = { weekly: windowAt(), fiveHour: windowAt() };
const single = { weekly: windowAt(), weeklyOnly: true };
const decide = (limits, config, runner = 'codex') => guidedQuotaDecision(runner, limits, config, now);

test('only explicit weekly-only Codex evidence permits a missing short window', () => {
  assert.equal(decide(single).go, true);
  assert.equal(decide({ ...single, fiveHour: null }).go, true);
  assert.equal(decide(single, {}, 'claude').go, false);
  for (const runner of ['codex', 'claude']) {
    assert.equal(decide(both, {}, runner).go, true);
    for (const incomplete of [null, {}, { weekly: windowAt() }, { ...single, weeklyOnly: 'true' }, { fiveHour: windowAt() }]) {
      assert.equal(decide(incomplete, {}, runner).go, false);
    }
  }
});

test('missing, expired, invalid and rejected windows stop a guided contribution', () => {
  assert.equal(decide({ ...both, status: 'rejected' }).go, false);
  for (const bad of [
    windowAt(0.1, 0), windowAt(0.1, -1), windowAt(-1), windowAt(NaN), windowAt('0.1'),
    { utilization: 0.1 }, { ...windowAt(), resetsAt: 'invalid' }, { ...windowAt(), status: 'rejected' },
  ]) {
    assert.equal(decide({ ...single, weekly: bad }).go, false);
    assert.equal(decide({ ...both, fiveHour: bad }).go, false);
    assert.equal(decide({ ...single, fiveHour: bad }).go, false);
  }
});

test('the guided gate always keeps the configured reserve', () => {
  for (const limits of [single, both]) {
    assert.match(decide({ ...limits, weekly: windowAt(0.8) }).reason, /reserve/);
    assert.match(decide(limits, { reserve: 0.95 }).reason, /reserve/);
    assert.throws(() => decide(limits, { reserve: -1 }), /Invalid quota reserve/);
  }
  assert.match(decide({ ...both, fiveHour: windowAt(0.8) }).reason, /reserve/);
});

test('only a guided attempt can proceed when the forecast says wait but the reserve has room', () => {
  for (const [runner, sample] of [['codex', single], ['codex', both], ['claude', both]]) {
    const limits = { ...sample, weekly: windowAt(0.32, 160) };
    assert.equal(quotaDecision(limits, { reserve: 0.2, pace: true, now }).paced, true);
    assert.equal(decide(limits, { pace: true }, runner).go, true);
    assert.equal(decide(limits, { reserve: 0.7 }, runner).go, false);
    assert.equal(decide({ ...limits, weekly: windowAt(0.8) }, {}, runner).go, false);
  }
});

test('connect checks sign-in privately, checks Codex quota and never starts a model', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'guided-connect-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const bin = fileURLToPath(new URL('../bin/swarm.mjs', import.meta.url));
  const env = { HOME: root, SWARM_HOME: root, CODEX_HOME: root, SWARM_NO_AUTO_UPDATE: '1', PATH: root };
  const script = (name, body) => fs.writeFileSync(path.join(root, name), '#!/bin/sh\n' + body, { mode: 0o755 });
  // Isolate discovery to these stubs. Missing gh stops a successful preflight before any network access.
  script('which', 'test -x "$HOME/$1" && echo "$HOME/$1"');
  const calls = path.join(root, 'calls');
  const connect = (runner, code = 0, ...extra) => {
    fs.writeFileSync(calls, '');
    const result = spawnSync(process.execPath, [bin, 'connect', '--repo', 'serg1210/swarm', '--task', 'core/demo', '--runner', runner, ...extra],
      { cwd: root, env: { ...env, EXIT: String(code) }, encoding: 'utf8', timeout: 5000 });
    assert.equal(result.status, 1, result.stderr);
    assert.doesNotMatch(result.stdout + result.stderr, /private-data|#pair=/);
    assert.equal(fs.existsSync(path.join(root, 'identity.json')), false);
    return result.stderr;
  };
  assert.match(connect('codex'), /Install and sign in/);
  for (const runner of ['codex', 'claude']) {
    script(runner, `[ "$1" = --version ] && echo "$1 0.131.0" && exit 0
echo "$*" >> "$HOME/calls"
if [ "$1" = app-server ]; then
  read -r one; echo '{"id":1,"result":{}}'
  read -r two; read -r three; echo '{"id":2,"error":{"code":-32601}}'
  exit 0
fi
echo private-data; echo private-data >&2; exit "$EXIT"`);
    assert.match(connect(runner, 1), runner === 'codex' ? /codex login/ : /claude auth login/);
    assert.equal(fs.readFileSync(calls, 'utf8'), runner === 'codex' ? 'login status\n' : 'auth status\n');
  }
  assert.match(connect('claude'), /GitHub repositories need/);
  assert.equal(fs.readFileSync(calls, 'utf8'), 'auth status\n');
  assert.match(connect('codex', 0, '--force'), /swarm quota --runner codex/);
  assert.match(fs.readFileSync(calls, 'utf8'), /^login status\n(app-server[^\n]*\n)?$/);

  const sessions = path.join(root, 'sessions');
  fs.mkdirSync(sessions);
  const write = (age, used) => fs.writeFileSync(path.join(sessions, 'rollout-demo.jsonl'), JSON.stringify({
    timestamp: new Date(Date.now() - age).toISOString(), type: 'token_count',
    rate_limits: { limit_id: 'codex', plan_type: 'self_serve_business_prolite',
      primary: { window_minutes: 10080, used_percent: used, resets_at: Math.floor(Date.now() / 1000) + 600 }, secondary: null },
  }));
  write(16 * 60_000, 5);
  assert.match(connect('codex'), /swarm quota --runner codex/);
  write(0, 5);
  assert.match(connect('codex'), /GitHub repositories need/);
  fs.writeFileSync(path.join(root, 'config.json'), '{"reserve":0.6}');
  write(0, 50);
  assert.match(connect('codex', 0, '--reserve', '0', '--force'), /reserve/);
});
