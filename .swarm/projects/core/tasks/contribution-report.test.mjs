import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { buildReport, codexModel } from '../../../../src/report.mjs';

const root = new URL('../../../../', import.meta.url);
const read = (p) => fs.readFileSync(new URL(p, root), 'utf8');

const init = {
  type: 'system', subtype: 'init', model: 'claude-opus-5-5', claude_code_version: '2.1.330',
  skills: ['frontend-design', 'xlsx'], plugins: [{ name: 'swarm' }], mcp_servers: [{ name: 'github', status: 'connected' }],
};
const assistant = (...names) => ({ type: 'assistant', message: { model: 'claude-opus-5-5', content: [{ type: 'text', text: 'hi' }, ...names.map((name) => ({ type: 'tool_use', name, input: {} }))] } });
const summary = 'Added the thing.\n\n## Approach\nUsed node:test and the existing parseFrontmatter helper.\n\n## Notes\nnone';

test('a Claude run: model from the CLI, tools counted, loaded skills listed', () => {
  const r = buildReport({ agent: { runner: 'claude', effort: 'high' }, events: [init, assistant('Read', 'Read', 'Edit'), assistant('Read')], prompt: 'the prompt', summary });
  assert.equal(r.v, 1);
  assert.equal(r.model, 'claude-opus-5-5');
  assert.equal(r.modelSource, 'cli');
  assert.equal(r.runner, 'claude');
  assert.equal(r.version, '2.1.330');
  assert.deepEqual(r.tools, { Edit: 1, Read: 3 });
  assert.deepEqual(Object.keys(r.tools), ['Edit', 'Read']);
  assert.deepEqual(r.loaded.skills, ['frontend-design', 'xlsx']);
  assert.deepEqual(r.loaded.plugins, ['swarm']);
  assert.deepEqual(r.loaded.mcpServers, ['github']);
  assert.equal(r.promptSha256, crypto.createHash('sha256').update('the prompt').digest('hex'));
  assert.equal(r.approach, 'Used node:test and the existing parseFrontmatter helper.');
});

test('no model is never a placeholder', () => {
  const r = buildReport({ agent: { runner: 'codex', model: 'codex-default' }, events: [], prompt: 'p', summary: 'done' });
  assert.equal(r.model, 'unknown');
  assert.equal(r.modelSource, 'unknown');
  assert.equal(r.approach, null);
  assert.deepEqual(r.loaded, { skills: [], plugins: [], mcpServers: [] });
  const s = buildReport({ agent: { runner: 'connector:cowork', model: 'claude-sonnet-5-5', selfReported: true }, events: [], prompt: 'p', summary: '' });
  assert.equal(s.model, 'claude-sonnet-5-5');
  assert.equal(s.modelSource, 'self-reported');
  const u = buildReport({ agent: { runner: 'connector:x', model: 'unreported', selfReported: true }, events: [], prompt: 'p', summary: '' });
  assert.equal(u.model, 'unknown');
});

test('the approach is bounded', () => {
  const r = buildReport({ agent: { runner: 'claude' }, events: [init], prompt: 'p', summary: '## Approach\n' + 'x'.repeat(5000) });
  assert.ok(r.approach.length <= 1500);
});

test('Codex model: events first, then config, else unknown', () => {
  assert.deepEqual(codexModel({ events: [{ type: 'session.created', model: 'gpt-6-codex' }], configToml: 'model = "o9"' }), { model: 'gpt-6-codex', source: 'cli' });
  assert.deepEqual(codexModel({ events: [], configToml: '# hi\nmodel = "gpt-6-codex"\n[profiles.x]\nmodel = "other"' }), { model: 'gpt-6-codex', source: 'config' });
  assert.deepEqual(codexModel({ events: [], configToml: '' }), { model: 'unknown', source: 'unknown' });
});

test('the prompt asks for an approach, receipts and pull requests carry the report', () => {
  assert.match(read('src/worker.mjs'), /## Approach/);
  assert.match(read('docs/receipt.schema.json'), /"report"/);
  assert.match(read('src/board/github.mjs'), /Contribution report/);
  assert.ok(!/codex-default/.test(read('src/runners/codex.mjs')), 'no placeholder model');
});
