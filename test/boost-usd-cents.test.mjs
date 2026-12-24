import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBoostUsd } from '../src/boost.mjs';

test('boost amounts allow at most two decimal places', () => {
  for (const value of ['20.999', 20.999, '5.000', 0.255]) {
    assert.throws(() => parseBoostUsd(value), { name: 'RangeError', message: /--usd.*dollars and cents/ });
  }
  for (const value of ['5', '12.5', '0.25', '20.99', 20.99, 0.29]) {
    assert.equal(parseBoostUsd(value), Number(value));
  }
});

test('boost format and range errors take precedence over precision', () => {
  assert.throws(() => parseBoostUsd('5.001x'), /above zero/);
  assert.throws(() => parseBoostUsd('0.249'), /at least \$0\.25/);
  assert.throws(() => parseBoostUsd(500.001), /--unlimited/);
});
