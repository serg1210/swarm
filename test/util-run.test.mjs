import test from 'node:test';
import assert from 'node:assert/strict';
import { run, must } from '../src/util.mjs';

test('run preserves an early exit and its diagnostics when stdin is still being written', async () => {
  // Exceed the pipe buffer so the child exits with a pending write.
  const input = Buffer.alloc(4 * 1024 * 1024);
  const args = ['-e', 'console.error("sign in first"); process.exitCode = 23'];
  const result = await run(process.execPath, args, { input });
  assert.deepEqual(result, { code: 23, stdout: '', stderr: 'sign in first\n', timedOut: false, cut: false });
  await assert.rejects(must(process.execPath, args, { input }), /failed \(exit 23\)\nsign in first/);
});

test('run still reports unexpected stdin and spawn errors', async () => {
  const failure = Object.assign(new Error('write failed'), { code: 'EIO' });
  await assert.rejects(run(process.execPath, ['-e', 'console.log("ready")'], {
    onStdout: (_, child) => child.stdin.emit('error', failure),
  }), error => error === failure);
  await assert.rejects(run('gh', [], { env: { PATH: '' }, input: 'test' }), /GitHub repositories need/);
});
