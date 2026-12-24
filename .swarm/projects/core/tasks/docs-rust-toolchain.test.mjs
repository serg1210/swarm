import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const doc = readFileSync(new URL('../../../../docs/TROUBLESHOOTING.md', import.meta.url), 'utf8');
const section = doc.split(/^## /m).slice(1).find(s => /^`[^`\n]*rustup could not choose a version of cargo[^`\n]*`/.test(s));

test('the guide has a section for the rustup message', () => {
  assert.ok(section, 'no section heading quotes the message in backticks');
});

test('the section explains the cause and gives the verified CI fix', () => {
  assert.ok(section, 'section missing');
  assert.match(section, /`HOME`/);
  const block = /```sh\n([\s\S]*?)```/.exec(section)?.[1] ?? '';
  assert.match(block, /rustup which cargo/);
  assert.match(block, /GITHUB_PATH/);
  assert.match(section, /secret/i);
  assert.match(section, /github\.com\/serg1210\/swarm\/issues\/398/);
});

test('the guide stays within its length limit', () => {
  const words = doc.split(/\s+/).filter(Boolean).length;
  assert.ok(words <= 900, `${words} words`);
});
