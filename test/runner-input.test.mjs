import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { run } from '../src/util.mjs';
import { runAgent } from '../src/runners/claude.mjs';

// Exceed the pipe buffer even if the child starts reading late.
const input = 'x'.repeat(4 * 1024 * 1024);

test('a runner refusing input retains its exit code and diagnostic', async () => {
  const result = await run(process.execPath, ['-e', 'console.error("Login required"); process.exitCode = 7'], { input });
  assert.equal(result.code, 7);
  assert.equal(result.stderr.trim(), 'Login required');
  assert.equal(result.timedOut, false);
});

test('a clean exit cannot hide an incomplete write', async () => {
  await assert.rejects(run(process.execPath, ['-e', 'process.exit(0)'], { input }), /Could not send input/);
});

test('a timeout during a blocked write still reports a timeout', async () => {
  const result = await run(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { input, timeoutMs: 100 });
  assert.equal(result.timedOut, true);
  assert.notEqual(result.code, 0);
});

test('Claude exiting early takes precedence over a success event', async t => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'runner-input-'));
  const original = process.env.PATH;
  t.after(() => {
    process.env.PATH = original;
    fs.rmSync(cwd, { recursive: true, force: true });
  });
  fs.writeFileSync(path.join(cwd, 'claude'), `#!/bin/sh
echo '{"type":"result","subtype":"success","result":"Done"}'
echo 'Session ended' >&2
exit 7
`, { mode: 0o755 });
  process.env.PATH = cwd + path.delimiter + original;
  const result = await runAgent({ cwd, prompt: input, timeoutMs: 10000 });
  assert.equal(result.ok, false);
  assert.equal(result.error, 'Session ended');
});
