// The reporter behind `npm test` and scripts/delivered-tests.mjs that keeps risky lines off a test file's stdout.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import cleanStdout, { risky } from '../scripts/clean-stdout.mjs';

const reporter = fileURLToPath(new URL('../scripts/clean-stdout.mjs', import.meta.url));

test('a line is risky when its third byte is not ASCII', () => {
  for (const line of ['\u203a step', '\u2713 done', '  \u2713 done', '! \u203a x', '\u{1f41d}']) assert.equal(risky(line), true, line);
  for (const line of ['', 'a', 'plain text', '# caf\u00e9', '\u00e9 x', 'abc \u2713']) assert.equal(risky(line), false, line);
});

test('the rest of a line that arrives in pieces is not taken for a new line', async () => {
  const before = process.exitCode;
  const events = ['long ', 'a \u2713 b\nok\n'].map((message) => ({ type: 'test:stdout', data: { file: 'a', message } }));
  const said = [];
  for await (const text of cleanStdout(events)) said.push(text);
  assert.deepEqual(said, []);
  assert.equal(process.exitCode, before);
});

test('a passing file that prints such a line fails the run and is named; the same line on stderr is fine', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-clean-stdout-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT; // set for this file; node --test would not run anything with it
  const run = (stream) => {
    const file = path.join(dir, `${stream}.test.mjs`);
    // The line comes before any result, so Node's own misreading cannot decide the outcome.
    fs.writeFileSync(file, `process.${stream}.write('\\u203a step\\n');\nimport test from 'node:test';\ntest('passes', () => {});\n`);
    return spawnSync(process.execPath, ['--test', `--test-reporter=${reporter}`, '--test-reporter-destination=stdout', file], { env, encoding: 'utf8' });
  };
  const bad = run('stdout');
  assert.equal(bad.status, 1, bad.stderr);
  assert.match(bad.stdout, /stdout\.test\.mjs: \u203a step\n/);
  const good = run('stderr');
  assert.equal(good.status, 0, good.stdout + good.stderr);
  assert.equal(good.stdout, '');
});
