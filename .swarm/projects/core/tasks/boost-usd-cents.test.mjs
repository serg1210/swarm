import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBoostUsd, BOOST_MIN_USD } from '../../../../src/boost.mjs';

test('amounts finer than a cent are refused', () => {
  for (const value of ['20.999', '5.001', 20.999, 0.255]) {
    assert.throws(() => parseBoostUsd(value), RangeError, String(value));
  }
});

test('dollars and cents are still accepted', () => {
  assert.equal(parseBoostUsd('5'), 5);
  assert.equal(parseBoostUsd('12.5'), 12.5);
  assert.equal(parseBoostUsd('20.99'), 20.99);
  assert.equal(parseBoostUsd(20.99), 20.99);
  assert.equal(parseBoostUsd(0.29), 0.29);
  assert.equal(parseBoostUsd(String(BOOST_MIN_USD)), BOOST_MIN_USD);
  assert.throws(() => parseBoostUsd('0x10'), RangeError);
});
