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

test('one primary command', () => {
  assert.ok(start, 'a section with id="start"');
  const marks = html.match(/data-install="primary"/g) || [];
  assert.equal(marks.length, 1);
  const at = start.search(/<[a-z]+[^>]*data-install="primary"/i);
  assert.ok(at >= 0, 'the primary block is inside #start');
  const block = element(start, at);
  assert.ok(block.includes(CMD));
  assert.match(block, /<button[^>]*>\s*Copy\s*<\/button>/);
});

test('three steps, in the right place', () => {
  const at = start.search(/<ol\b/i);
  assert.ok(at > start.search(/data-install="primary"/), 'the steps come after the command');
  const ol = element(start, at);
  assert.equal((ol.match(/<li\b/gi) || []).length, 3);
  assert.match(ol, /set up Swarm/);
  assert.match(ol, /leftover/i);
});

test('tabs for every app', () => {
  const at = start.search(/<[a-z]+[^>]*role="tablist"/i);
  assert.ok(at > start.search(/<ol\b/i), 'the tabs come after the steps');
  const list = element(start, at);
  const tabs = [...list.matchAll(/<[a-z]+[^>]*role="tab"[^>]*>([\s\S]*?)<\//gi)].map((m) => m[1].replace(/<[^>]+>/g, '').trim());
  assert.deepEqual(tabs, ['Terminal', 'Claude Code', 'Desktop app', 'VS Code']);
  assert.ok(start.includes('/plugin install swarm --marketplace serg1210/swarm'));
  assert.ok(start.includes('https://claude.ai/customize/plugins'));
  assert.match(start, /vscode:\/\/anthropic\.claude-code\/install-plugin/);
  assert.match(html, /ArrowRight/);
  assert.match(html, /try\s*{[^}]*localStorage/);
});

test('requirements folded away, said once', () => {
  const at = start.search(/<details\b/i);
  assert.ok(at > start.search(/role="tablist"/), 'the details come last');
  const details = element(start, at);
  assert.match(details, /<summary[^>]*>\s*What you need\s*<\/summary>/);
  for (const need of ['Claude Code', 'git', 'Node 20', 'gh']) assert.ok(details.includes(need), need);
  assert.equal((html.match(/Node 20/g) || []).length, 1);
});
