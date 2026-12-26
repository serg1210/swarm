// A shortened progress line is published as is, so it must not end in half an emoji.
import test from 'node:test';
import assert from 'node:assert/strict';
import { progressStatus } from '../src/progress.mjs';

const START = 'Running check: ';
const checking = (check) => progressStatus({ kind: 'checking', check });

test('an emoji on the cut is dropped whole', () => {
  // Characters 79 and 80 are the emoji's two halves; only the first would fit before the "…".
  const fill = 'a'.repeat(78 - START.length);
  assert.equal(checking(fill + '😀 and more'), START + fill + '…');
});

test('an emoji that fits before the cut is kept whole', () => {
  const fill = 'a'.repeat(77 - START.length);
  const s = checking(fill + '😀 and more');
  assert.equal(s, START + fill + '😀…');
  assert.equal(s.length, 80);
});

test('a line of exactly 80 characters keeps its last emoji', () => {
  const check = 'a'.repeat(78 - START.length) + '😀';
  assert.equal(checking(check), START + check);
});

test('the other lines that carry a name are shortened the same way', () => {
  for (const n of [40, 41, 42, 43]) {
    const name = 'a'.repeat(n) + '😀'.repeat(40);
    for (const step of [{ kind: 'failed', check: name }, { kind: 'claimed', runner: name }, { kind: 'writing', runner: name }]) {
      const s = progressStatus(step);
      assert.match(s, /😀…$/u, `${step.kind} at ${n}`);
      assert.ok(s.length === 79 || s.length === 80, `${step.kind} at ${n}`);
    }
  }
});
