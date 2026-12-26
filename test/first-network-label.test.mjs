import test from 'node:test';
import assert from 'node:assert/strict';
import { firstPreview, renderFirst } from '../src/first.mjs';

const OFF = 'Verification network off';
const ON = 'This project requests network access for verification.';
const row = (network, state = 'open') => ({
  repo: 'o/demo', github: 'o/demo', state, base: 'a'.repeat(40),
  project: { verify: [{ name: 'unit' }], sandbox: { network } },
  task: { ref: 'p/a', size: 'S', title: 'Make a change', paths: ['src/**'], verify: [] },
});

test('a preview says whether verification has the network', () => {
  for (const [network, shown, hidden] of [[false, OFF, ON], [true, ON, OFF]]) {
    const p = firstPreview([row(network)]);
    const lines = renderFirst(p).split('\n');
    assert.equal(p.network, network);
    assert.equal(lines.filter((l) => l === shown).length, 1);
    assert.ok(!lines.includes(hidden));
    assert.match(lines[0], /^Preview only\./);
    assert.equal(lines.at(-1), p.start);
  }
});

test('an unknown network setting is not described as offline', () => {
  const { network, ...p } = firstPreview([row(false)]);
  for (const extra of [{}, { network: undefined }, { network: null }]) {
    const text = renderFirst({ ...p, ...extra });
    assert.ok(!text.includes(OFF) && !text.includes(ON));
  }
});

test('an empty queue is not described as offline', () => {
  for (const rows of [[], [row(false, 'claimed')]]) {
    const p = firstPreview(rows);
    assert.equal(p.task, null);
    assert.ok(!renderFirst(p).includes(OFF));
    assert.ok(!renderFirst({ ...p, network: false }).includes(OFF));
  }
});
