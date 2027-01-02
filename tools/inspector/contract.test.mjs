import { readFileSync } from 'node:fs';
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
  const tools = ['swarm_status', 'swarm_choose', 'swarm_begin', 'swarm_finish', 'swarm_project', 'swarm_job']
    .map(name => ({ name, inputSchema: { type: 'object' } }));
  assert.equal(checkTools({ tools }), 6);
  assert.throws(() => checkTools({ tools: tools.slice(1) }), /Missing/);
  assert.throws(() => checkTools({ tools: [...tools, tools[0]] }), /Duplicate/);
  tools[0].inputSchema.type = 'string';
  assert.throws(() => checkTools({ tools }), /object input/);
});

// Exercise the actual CLI and shipped plugin over stdio, with no account or network.
test('both launchers agree on tool schemas, selection and the project board', () => {
  const manifests = launchers.map(entry => isolated(entry, (path, options) => {
    const version = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url))).version;
    const uri = 'ui://swarm/project-' + version + '.html';
    const input = [
      { id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1' } } },
      { method: 'notifications/initialized' },
      { id: 2, method: 'tools/list' },
      { id: 3, method: 'tools/call', params: { name: 'swarm_choose', arguments: {} } },
      { id: 4, method: 'resources/list' },
      { id: 5, method: 'resources/read', params: { uri } },
      { id: 6, method: 'tools/call', params: { name: 'swarm_project', arguments: { project: '../bad' } } },
    ].map(msg => JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n').join('');
    const output = execFileSync(process.execPath, [path, 'mcp'], { ...options, input });
    const replies = output.trim().split('\n').map(line => JSON.parse(line));
    assert.deepEqual(replies.map(r => r.id), [1, 2, 3, 4, 5, 6], entry);
    const [init, list, choice, resources, read, invalid] = replies.map(r => r.result);
    assert.equal(init.serverInfo.name, 'swarm');
    assert.equal(init.serverInfo.version, version);
    checkTools(list);
    checkChoice(choice);
    const project = list.tools.find(t => t.name === 'swarm_project');
    assert.equal(project.annotations.readOnlyHint, true);
    assert.equal(project._meta.ui.resourceUri, uri);
    assert.ok(resources.resources.some(r => r.uri === uri));
    const [board] = read.contents;
    assert.equal(board.uri, uri);
    assert.equal(board.mimeType, 'text/html;profile=mcp-app');
    assert.ok(board.text.includes('ui/initialize'));
    assert.equal(invalid.isError, true);
    assert.match(invalid.content[0].text, /Invalid project selection/);
    return list.tools.map(t => [t.name, t.inputSchema]).sort(([a], [b]) => a.localeCompare(b));
  }));
  assert.deepEqual(manifests[0], manifests[1]);
});

test('the packaged launcher reports the release version and opts into the same role contract', () => {
  const version = JSON.parse(readFileSync(new URL('../../plugin/.claude-plugin/plugin.json', import.meta.url))).version;
  const manifests = launchers.map(entry => isolated(entry, (path, options) => {
    assert.equal(execFileSync(process.execPath, [path, 'version'], options).trim(), version);
    const input = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) + '\n';
    const { result } = JSON.parse(execFileSync(process.execPath, [path, 'mcp'], {
      ...options, input, env: { ...options.env, SWARM_ACTIVITY_ROLES: '1' },
    }));
    return ['swarm_begin', 'swarm_donate'].map(name => {
      const schema = result.tools.find(t => t.name === name).inputSchema;
      assert.ok(!schema.required?.includes('role'));
      const roles = schema.properties.role.enum;
      assert.ok(roles.includes('QA Engineer'));
      return roles;
    });
  }));
  assert.deepEqual(manifests[0], manifests[1]);
});
