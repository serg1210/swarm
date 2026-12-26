// `swarm adopt <repo> --require-checks` against a stand-in for `gh`: when an existing rule counts as in place.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const bin = path.resolve(import.meta.dirname, '../../../../bin/swarm.mjs');
const ACTIONS = 15368; // the GitHub Actions app

const GH = `#!${process.execPath}
const fs = require('node:fs');
const args = process.argv.slice(2);
const [method, endpoint] = args[1] === '-X' ? [args[2], args[3]] : ['GET', args[1]];
const send = (v) => { fs.writeSync(1, JSON.stringify(v)); process.exit(0); };
const rule = JSON.parse(process.env.RULE);
if (method !== 'GET') {
  fs.appendFileSync(process.env.WRITES, method + ' ' + endpoint + ' ' + fs.readFileSync(0, 'utf8') + '\\n');
  send({ id: 7 });
}
if (endpoint === 'repos/org/pkg') send({ default_branch: 'main', allow_merge_commit: true, permissions: { admin: true } });
if (endpoint.includes('/contents/')) send([{ type: 'dir', name: 'core' }]);
if (endpoint === 'repos/org/pkg/actions/permissions') send({ enabled: true });
if (endpoint.startsWith('repos/org/pkg/rulesets?')) send(rule ? [{ id: 7, name: rule.name }] : []);
if (endpoint === 'repos/org/pkg/rulesets/7') send(rule);
fs.writeSync(2, 'gh: Not Found (HTTP 404)\\n');
process.exit(1);
`;

function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rule-actions-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, 'gh'), GH, { mode: 0o755 });
  const writes = path.join(root, 'writes');
  return (rule) => {
    fs.rmSync(writes, { force: true });
    const env = { HOME: root, PATH: root, SWARM_HOME: path.join(root, 'home'), SWARM_NO_AUTO_UPDATE: '1', NO_COLOR: '1', WRITES: writes, RULE: JSON.stringify(rule) };
    const r = spawnSync(process.execPath, [bin, 'adopt', 'org/pkg', '--require-checks'], { cwd: root, env, encoding: 'utf8', timeout: 30_000 });
    return { passed: r.status === 0, text: r.stdout + r.stderr, writes: fs.existsSync(writes) ? fs.readFileSync(writes, 'utf8').trim().split('\n') : [] };
  };
}

/** The rule Swarm itself writes, read back from what the command sent. */
function own(run) {
  const made = run(null);
  assert.ok(made.passed, made.text);
  assert.equal(made.writes.length, 1);
  return JSON.parse(made.writes[0].replace(/^POST repos\/org\/pkg\/rulesets /, ''));
}
const withChecks = (rule, checks) => ({ ...rule, rules: rule.rules.map((r) => (r.type === 'required_status_checks' ? { ...r, parameters: { ...r.parameters, required_status_checks: checks } } : r)) });

test('the rule Swarm writes is recognised, alone or next to other checks', (t) => {
  const run = setup(t);
  const rule = own(run);
  const good = [{ context: 'verify', integration_id: ACTIONS }, { context: 'swarm-review', integration_id: ACTIONS }];
  for (const checks of [good, [...good].reverse(), [{ context: 'lint' }, ...good]]) {
    const r = run(withChecks(rule, checks));
    assert.ok(r.passed, r.text);
    assert.match(r.text, /already there/);
    assert.deepEqual(r.writes, []);
  }
});

test('a rule that takes a check from any source is reported, not called in place', (t) => {
  const run = setup(t);
  const rule = own(run);
  for (const name of ['verify', 'swarm-review']) {
    for (const from of [{}, { integration_id: null }, { integration_id: 1234 }]) {
      const checks = ['verify', 'swarm-review'].map((context) => (context === name ? { context, ...from } : { context, integration_id: ACTIONS }));
      const r = run(withChecks(rule, checks));
      const label = `${name} ${JSON.stringify(from)}`;
      assert.equal(r.passed, false, label);
      assert.doesNotMatch(r.text, /already there/, label);
      for (const part of ['`' + name + '`', 'GitHub Actions', 'Nothing was changed. Fix or delete it under Settings, Rules, then run this again.']) assert.ok(r.text.includes(part), `${label}: ${part}`);
      assert.deepEqual(r.writes, [], label);
    }
  }
});

test('a check that is not required at all keeps its own message', (t) => {
  const run = setup(t);
  const r = run(withChecks(own(run), [{ context: 'verify', integration_id: ACTIONS }]));
  assert.equal(r.passed, false);
  assert.ok(r.text.includes('does not require `swarm-review`.'), r.text);
  assert.deepEqual(r.writes, []);
});
