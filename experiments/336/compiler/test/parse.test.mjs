import test from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../src/parse.mjs';

test('multiplication binds first and subtraction associates left', () => {
  const input = Object.freeze(['10', '-', '2', '*', '3', '-', '1']);
  assert.deepEqual(parse(input), ['PUSH 10', 'PUSH 2', 'PUSH 3', 'MUL', 'SUB', 'PUSH 1', 'SUB']);
});

test('unary negation binds to a group or single operand', () => {
  assert.deepEqual(parse(['-', '(', '1', '+', '2', ')', '*', '-', '-', '3']),
    ['PUSH 1', 'PUSH 2', 'ADD', 'NEG', 'PUSH 3', 'NEG', 'NEG', 'MUL']);
  assert.deepEqual(parse(['4', '-', '-', '5']), ['PUSH 4', 'PUSH 5', 'NEG', 'SUB']);
});

test('rejects incomplete, adjacent, unbalanced and unknown tokens', () => {
  assert.throws(() => parse('1'), TypeError);
  for (const tokens of [[], ['-'], ['1', '+'], ['1', '2'], ['1', '(', '2', ')'],
    ['(', ')'], ['(', '1'], ['1', ')'], ['+', '1'], ['1', '*', '*', '2'],
    ['1', 'NEG', '2'], ['-1'], ['2.3'], [2], ['1x'], ['1', '+', ')']]) {
    assert.throws(() => parse(tokens), SyntaxError, JSON.stringify(tokens));
  }
});

test('deep grouping does not require recursive calls', () => {
  const depth = 20000;
  assert.deepEqual(parse([...Array(depth).fill('('), '0', ...Array(depth).fill(')')]), ['PUSH 0']);
});
