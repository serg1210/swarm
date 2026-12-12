// `swarm doctor --json`: the same checks as the text output, as one JSON document on stdout.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'swarm.mjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-doctor-json-'));
// A repository that does not exist, so the submit check fails here without touching the network.
const repo = path.join(tmp, 'missing.git');
// A fresh home for each run, so one run's leftovers cannot change the next one's details.
const doctor = (args) =>
  spawnSync(process.execPath, [BIN, 'doctor', '--repo', repo, ...args], { env: { ...process.env, SWARM_HOME: fs.mkdtempSync(path.join(tmp, 'home-')) }, encoding: 'utf8' });

test('doctor --json prints the same checks as the text output, and nothing else on stdout', () => {
  const r = doctor(['--json']);
  const out = JSON.parse(r.stdout);
  assert.deepEqual(Object.keys(out), ['ok', 'checks']);
  for (const check of out.checks) {
    assert.deepEqual(Object.keys(check), ['ok', 'label', 'detail']);
    assert.equal(typeof check.ok, 'boolean');
    assert.equal(typeof check.detail, 'string');
    assert.ok(!/\u001b\[/.test(check.label + check.detail), 'no colour codes');
  }
  const submit = out.checks.find((x) => x.label === `can submit to ${repo}`);
  assert.equal(submit.ok, false);
  assert.equal(out.ok, false);
  assert.equal(r.status, 1);
  const identity = out.checks.at(-1);
  assert.equal(identity.label, 'identity: none yet');
  assert.equal(identity.ok, true);

  const text = doctor([]);
  assert.equal(text.status, 1);
  const lines = text.stdout
    .replace(/\u001b\[[0-9;]*m/g, '')
    .split('\n')
    .filter((l) => /^[✓✗] /.test(l));
  assert.equal(lines.length, out.checks.length);
  out.checks.forEach((x, i) => {
    const head = `${x.ok ? '✓' : '✗'} ${x.label}`;
    // The failed clone's message names that run's own home directory, so only its start is compared.
    if (x === submit) assert.ok(lines[i].startsWith(head + '  '), lines[i]);
    else assert.equal(lines[i], `${head}${x.detail ? '  ' + x.detail : ''}`);
  });
});
