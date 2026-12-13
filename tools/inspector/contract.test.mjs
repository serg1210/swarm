import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { checkChoice, checkTools, isolated, launchers, result } from './contract.mjs';

test('malformed or failed Inspector responses cannot pass', () => {
  for (const response of ['not-json', '{}', '{"error":{"code":5},"result":{}}']) {
    assert.throws(() => result(response));
  }
  const good = { content: [{ type: 'text', text: '{"default":"serg1210/swarm","chosenProjects":[]}' }] };
  checkChoice(result(JSON.stringify({ result: good })));
  assert.throws(() => checkChoice({ ...good, isError: true }));
  assert.throws(() => checkChoice({ content: [{ type: 'text', text: '{}' }] }));
});

test('missing tools, duplicates and incorrect input types cannot pass', () => {
  const tools = ['swarm_status', 'swarm_choose', 'swarm_begin', 'swarm_finish']
    .map(name => ({ name, inputSchema: { type: 'object' } }));
  assert.equal(checkTools({ tools }), 4);
  assert.throws(() => checkTools({ tools: tools.slice(1) }), /Missing/);
  assert.throws(() => checkTools({ tools: [...tools, tools[0]] }), /Duplicate/);
  tools[0].inputSchema.type = 'string';
  assert.throws(() => checkTools({ tools }), /object input/);
});

// An offline check of the actual servers. smoke.mjs separately exercises Inspector itself.
for (const entry of launchers) {
  test('direct stdio contract with ' + entry, () => isolated(entry, (path, options) => {
    const input = [
      { id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1' } } },
      { method: 'notifications/initialized' },
      { id: 2, method: 'tools/list' },
      { id: 3, method: 'tools/call', params: { name: 'swarm_choose', arguments: {} } },
    ].map(msg => JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n').join('');
    const output = execFileSync(process.execPath, [path, 'mcp'], { ...options, input });
    const replies = output.trim().split('\n').map(line => JSON.parse(line));
    assert.deepEqual(replies.map(r => r.id), [1, 2, 3]);
    assert.equal(replies[0].result.serverInfo.name, 'swarm');
    checkTools(replies[1].result);
    checkChoice(replies[2].result);
  }));
}
