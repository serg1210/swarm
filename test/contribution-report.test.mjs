import test from 'node:test';
import assert from 'node:assert/strict';
import { buildReport, codexModel, approachOf, reportMarkdown } from '../src/report.mjs';
import { parseStream } from '../src/runners/claude.mjs';
import { parseStream as parseCodex } from '../src/runners/codex.mjs';

test('the Claude stream keeps what the report needs: init and tool names, not tool inputs', () => {
  const stream = [
    { type: 'system', subtype: 'init', model: 'claude-opus-5-5', claude_code_version: '2.1.330', skills: ['xlsx'], plugins: [{ name: 'swarm', path: '/x' }], mcp_servers: [{ name: 'github', status: 'connected' }], cwd: '/secret' },
    { type: 'assistant', message: { model: 'claude-opus-5-5', content: [{ type: 'tool_use', name: 'Read', input: { file_path: '/a' } }, { type: 'tool_use', name: 'Grep', input: {} }] } },
    { type: 'assistant', message: { model: 'claude-opus-5-5', content: [{ type: 'text', text: 'done' }] } },
    { type: 'result', subtype: 'success', result: 'Done.\n\n## Approach\nRead first.', usage: {} },
  ].map((e) => JSON.stringify(e)).join('\n');
  const r = parseStream(stream);
  assert.equal(r.events.length, 2);
  assert.equal(JSON.stringify(r.events).includes('/secret'), false);
  assert.equal(JSON.stringify(r.events).includes('file_path'), false);
  const report = buildReport({ agent: { runner: 'claude' }, events: r.events, prompt: 'p', summary: r.summary });
  assert.deepEqual(report.tools, { Grep: 1, Read: 1 });
  assert.deepEqual(report.loaded, { skills: 1, plugins: 1, mcpServers: 1 }, 'only counts: extras can be private');
  assert.ok(!JSON.stringify(report).includes('xlsx') && !JSON.stringify(report).includes('github'));
  assert.equal(report.modelSource, 'cli');
  assert.equal(report.approach, 'Read first.');
});

test('a Codex model named in its stream is recorded as from the CLI; a config model as config', () => {
  const r = parseCodex(JSON.stringify({ type: 'session.created', model: 'gpt-6-codex' }));
  assert.equal(r.model, 'gpt-6-codex');
  assert.equal(r.modelSource, 'cli');
  assert.equal(parseCodex('').model, null);
  const fromConfig = buildReport({ agent: { runner: 'codex', model: 'o9', modelSource: 'config' }, events: [], prompt: 'p', summary: '' });
  assert.equal(fromConfig.model, 'o9');
  assert.equal(fromConfig.modelSource, 'config');
  assert.deepEqual(codexModel({ events: [{ model: 'codex-default' }], configToml: 'model = "unreported"' }), { model: 'unknown', source: 'unknown' });
});

test('the approach stops at the next heading and is absent without one', () => {
  assert.equal(approachOf('x\n## Approach\nA\nB\n### Tests\nT'), 'A\nB');
  assert.equal(approachOf('## Approaches taken\nno'), null);
  assert.equal(approachOf('## Approach\n\n## Next'), null);
});

test('the pull request section names model, source, version, attempts, tools and approach, and counts extras', () => {
  const report = buildReport({
    agent: { runner: 'claude', effort: 'high' },
    events: [{ type: 'system', subtype: 'init', model: 'claude-opus-5-5', claude_code_version: '2.1.330', skills: ['xlsx'], plugins: ['swarm'] }, { type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Edit' }, { type: 'tool_use', name: 'Read' }, { type: 'tool_use', name: 'Read' }] } }],
    prompt: 'p',
    summary: '## Approach\nSmall edit.',
  });
  const md = reportMarkdown(report, { attempts: 2 }).join('\n');
  assert.match(md, /### Contribution report/);
  assert.match(md, /claude-opus-5-5.*\(cli\)/);
  assert.match(md, /2\.1\.330/);
  assert.match(md, /2 attempt\(s\)/);
  assert.match(md, /`Read` ×2, `Edit` ×1/);
  assert.match(md, /1 skills, 1 plugins, 0 MCP servers/);
  assert.doesNotMatch(md, /xlsx/);
  assert.match(md, /Small edit\./);
  assert.deepEqual(reportMarkdown(null), []);
});

test('nothing private reaches the public report: MCP tool names, cloud ARNs, home paths', () => {
  const report = buildReport({
    agent: { runner: 'claude' },
    events: [
      { type: 'system', subtype: 'init', model: 'arn:aws:bedrock:us-east-1:123456789012:inference-profile/claude-opus-5-5' },
      { type: 'assistant', message: { content: [{ type: 'tool_use', name: 'mcp__acme-internal__lookup' }, { type: 'tool_use', name: 'mcp__plugin_secret_srv__x' }, { type: 'tool_use', name: 'Read' }] } },
    ],
    summary: '## Approach\nEdited /Users/jane/work/x.mjs and C:\\Users\\bob\\y.js.',
  });
  const out = JSON.stringify(report);
  assert.deepEqual(report.tools, { Read: 1, mcp: 2 });
  assert.equal(report.model, 'claude-opus-5-5');
  for (const s of ['acme-internal', 'secret', '123456789012', 'jane', 'bob']) assert.ok(!out.includes(s), s);
});


test('a receipt and a review publish a cloud model id without the account number', async () => {
  const { buildReceipt, buildReview } = await import('../src/receipt.mjs');
  const { generateKeyPairSync } = await import('node:crypto');
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const identity = {
    id: 'w', handle: 'w',
    publicKey: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
    privateKey: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'),
  };
  const agent = { runner: 'claude', model: 'arn:aws:bedrock:us-east-1:123456789012:inference-profile/claude-opus-5-5' };
  const receipt = buildReceipt({ project: { id: 'core' }, task: { id: 'x' }, base: 'b', work: 'w', tree: 't', diff: { sha256: 'd', files: [], lines: 0 }, agent, usage: {}, verify: { results: [] }, sandbox: 'none', attempts: 1, identity });
  const review = buildReview({ receipt, verdict: 'approve', notes: '', verify: { results: [] }, agent, usage: {}, sandbox: 'none', identity });
  for (const doc of [receipt, review]) {
    assert.equal(doc.agent.model, 'claude-opus-5-5');
    assert.ok(!JSON.stringify(doc).includes('123456789012'));
  }
});
