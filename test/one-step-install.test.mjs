import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'site', 'index.html'), 'utf8');
const CMD = 'claude plugin install swarm --marketplace serg1210/swarm';

/** The text of the element that opens at `start`, up to its matching close tag. */
function element(src, start) {
  const tag = /^<([a-z0-9]+)/i.exec(src.slice(start))[1];
  const re = new RegExp(`<${tag}\\b|</${tag}>`, 'gi');
  re.lastIndex = start;
  let depth = 0;
  for (let m; (m = re.exec(src)); ) {
    depth += m[0].startsWith('</') ? -1 : 1;
    if (depth === 0) return src.slice(start, m.index + m[0].length);
  }
  throw new Error(`<${tag}> is not closed`);
}
const startAt = html.search(/<[a-z]+[^>]*\bid="start"/i);
const start = startAt >= 0 ? element(html, startAt) : '';

test('one primary command, with the only filled button of the view', () => {
  assert.ok(start, 'a section with id="start"');
  const marks = html.match(/data-install="primary"/g) || [];
  assert.equal(marks.length, 1);
  const at = start.search(/<[a-z]+[^>]*data-install="primary"/i);
  assert.ok(at >= 0, 'the primary block is inside #start');
  const block = element(start, at);
  assert.ok(block.includes(CMD));
  assert.match(block, /<button class="btn primary"[^>]*>Copy command<\/button>/);
  assert.equal((start.match(/class="btn primary"/g) || []).length, 1);
});

test('what to do next follows the command in one sentence', () => {
  const next = start.slice(start.search(/data-install="primary"/));
  assert.match(next, /^[^]*?<\/div>\s*<p class="after">Then say <q>set up Swarm<\/q> in Claude and choose how to use your leftover quota\.<\/p>/);
  assert.doesNotMatch(start, /<ol\b/);
});

test('every other way to install is listed without tabs', () => {
  const at = start.search(/<dl class="ways"/);
  assert.ok(at > start.search(/class="after"/), 'the other ways come after the command');
  const list = element(start, at);
  const names = [...list.matchAll(/<dt>([^<]*)<\/dt>/g)].map((m) => m[1]);
  assert.deepEqual(names, ['Inside Claude Code', 'Desktop app', 'VS Code', 'Codex, Hermes or a cloud session']);
  assert.ok(list.includes('/plugin install swarm --marketplace serg1210/swarm'));
  assert.ok(list.includes('https://claude.ai/customize/plugins'));
  assert.match(list, /vscode:\/\/anthropic\.claude-code\/install-plugin/);
  assert.match(list, /docs\/INSTALL\.md/);
  assert.doesNotMatch(start, /role="tab/);
});

test('requirements come last, said once', () => {
  const at = start.search(/<h2 id="requirements">What you need<\/h2>/);
  assert.ok(at > start.search(/<dl class="ways"/), 'the requirements come last');
  const needs = start.slice(at);
  for (const need of ['Claude Code', 'git', 'Node 20', 'gh']) assert.ok(needs.includes(need), need);
  assert.equal((html.match(/Node 20/g) || []).length, 1);
});
