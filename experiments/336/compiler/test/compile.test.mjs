import { compile } from '../src/compile.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

test('stack machine agrees with independently computed arithmetic', () => {
  for (let i = 0; i < 1000; i++) {
    const stack = [];
    for (const op of compile(`-(${i}+2) * 3 - -4`)) {
      if (op.startsWith('PUSH ')) stack.push(Number(op.slice(5)));
      else if (op === 'NEG') stack.push(-stack.pop());
      else {
        const b = stack.pop(), a = stack.pop();
        stack.push(({ADD:a+b, SUB:a-b, MUL:a*b})[op]);
      }
    }
    assert.deepEqual(stack, [4 - 3*(i+2)]);
  }
  for (const text of ['', '3*', '1 2', 'x', '(3', '2/0']) assert.throws(() => compile(text), SyntaxError);
});
