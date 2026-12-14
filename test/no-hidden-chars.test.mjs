import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

// Bidi overrides and zero-width marks make code read differently than it runs: write them as \u escapes.
test('tracked text files contain no literal format characters', () => {
  const root = new URL('..', import.meta.url);
  const files = execFileSync('git', ['ls-files', '*.mjs', '*.js', '*.json', '*.md', '*.html', '*.yml'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
  const found = files.filter(f => /\p{Cf}/u.test(fs.readFileSync(new URL(f, root), 'utf8').replace(/^\uFEFF/, '')));
  assert.deepEqual(found, []);
});
