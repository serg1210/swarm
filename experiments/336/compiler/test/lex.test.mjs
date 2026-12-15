import test from 'node:test';
import assert from 'node:assert/strict';
import { lex } from '../src/lex.mjs';

test('separates operators and preserves decimal text', () => {
  assert.deepEqual(lex(' -(0012 +\t9007199254740993)*3\n-2'),
    ['-', '(', '0012', '+', '9007199254740993', ')', '*', '3', '-', '2']);
});

test('whitespace separates integers without producing tokens', () => {
  assert.deepEqual(lex('2\r\n3'), ['2', '3']);
  assert.deepEqual(lex(' '), []);
  assert.deepEqual(lex(''), []);
});

test('invalid characters are never skipped', () => {
  for (const input of ['x1', '2/4', '0x10', '2.4', '3e4', '４', '1\0', '12😃']) {
    assert.throws(() => lex(input), SyntaxError);
  }
  assert.throws(() => lex('12@34'), /offset 2/);
  assert.throws(() => lex(null), TypeError);
  assert.deepEqual(lex('7'), ['7']);
});
