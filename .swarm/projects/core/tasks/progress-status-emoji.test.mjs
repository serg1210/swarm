import test from 'node:test';
import assert from 'node:assert/strict';
import { progressStatus } from '../../../../src/progress.mjs';

test('a shortened line never ends in half an emoji', () => {
  for (let n = 55; n <= 70; n++) {
    const s = progressStatus({ kind: 'checking', check: 'a'.repeat(n) + '😀 more words here' });
    assert.ok(s.isWellFormed(), 'well-formed at ' + n + ': ' + JSON.stringify(s));
    assert.ok(s.length <= 80, 'at most 80 at ' + n);
  }
});

test('short and plain long lines are unchanged', () => {
  const short = progressStatus({ kind: 'checking', check: 'unit 😀' });
  assert.ok(!short.endsWith('…'));
  assert.ok(short.includes('unit 😀'));
  const long = progressStatus({ kind: 'checking', check: 'a'.repeat(120) });
  assert.equal(long.length, 80);
  assert.ok(long.endsWith('a…'));
});
