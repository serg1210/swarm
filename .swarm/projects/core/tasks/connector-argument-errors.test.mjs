import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-arguments-'));
process.env.SWARM_HOME = home; // before the import: the connector reads it once
const { handle, TOOLS } = await import('../../../../src/mcp.mjs');
test.after(() => fs.rmSync(home, { recursive: true, force: true }));

// No real tool runs here: each one is replaced by a recorder for the length of a test.
const runs = [];
test.beforeEach((t) => {
  runs.length = 0;
  for (const tool of TOOLS) t.mock.method(tool, 'run', async (args) => (runs.push(args), { text: 'ran' }));
});
const call = async (name, args) => {
  const response = await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, ...(args === undefined ? {} : { arguments: args }) } });
  return { ...response.result, text: response.result?.content?.[0]?.text, error: response.error };
};
const required = (tool) => Object.fromEntries((tool.inputSchema.required || []).map((name) => [name, 'x']));

test('an argument the tool does not have stops the call and is named', async () => {
  for (const [name, args, wrong, right] of [
    ['swarm_donate', { dryRun: true }, 'dryRun', 'dry_run'],
    ['swarm_choose', { repo: 'acme/app', project: 'core' }, 'project', 'remove'],
  ]) {
    const { isError, text } = await call(name, args);
    assert.equal(runs.length, 0, `${name} ran although "${wrong}" is not one of its arguments`);
    assert.equal(isError, true);
    assert.match(text, /^Error: /);
    for (const word of [name, wrong, right]) assert.ok(text.includes(word), `"${text}" does not mention ${word}`);
  }
});

test('a missing required argument is named instead of becoming "undefined"', async () => {
  for (const [name, args, missing] of [['swarm_job', {}, ['job']], ['swarm_job', undefined, ['job']], ['swarm_edit', { session: 'x', path: 'a' }, ['old_text', 'new_text']]]) {
    const { isError, text } = await call(name, args);
    assert.equal(runs.length, 0, `${name} ran without ${missing}`);
    assert.equal(isError, true);
    assert.match(text, /^Error: /);
    assert.doesNotMatch(text, /undefined/);
    for (const word of [name, ...missing]) assert.ok(text.includes(word), `"${text}" does not mention ${word}`);
  }
});

test('every tool is checked against its own schema', async () => {
  for (const tool of TOOLS) {
    const res = await call(tool.name, { ...required(tool), no_such_argument: 1 });
    assert.equal(res.isError, true, tool.name);
    assert.ok(res.text.includes('no_such_argument'), tool.name);
  }
  assert.equal(runs.length, 0);
});

test('correct calls still reach the tool unchanged', async () => {
  for (const tool of TOOLS) {
    const args = Object.fromEntries(Object.keys(tool.inputSchema.properties).map((name) => [name, 'x']));
    for (const given of [required(tool), args]) {
      const res = await call(tool.name, given);
      assert.equal(res.isError, false, `${tool.name}: ${res.text}`);
      assert.deepEqual(runs.at(-1), given);
    }
  }
  assert.equal((await call('swarm_write', { session: 'x', path: 'a', content: '' })).isError, false, 'an empty file is allowed');
  assert.equal((await call('swarm_status')).isError, false, 'no arguments at all');
  assert.match((await call('swarm_nothing', {})).error.message, /Unknown tool/);
});
