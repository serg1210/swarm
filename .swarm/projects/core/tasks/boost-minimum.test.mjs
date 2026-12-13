import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBoostUsd, parseBoostAmount } from '../../../../src/boost.mjs';

test('an amount below one run budget is refused with the minimum', () => {
  for (const tiny of ['0.1', '0.24', 0.01]) {
    assert.throws(() => parseBoostUsd(tiny), (e) => e instanceof RangeError && e.message.includes('--usd') && e.message.includes('0.25'), String(tiny));
  }
  assert.throws(() => parseBoostAmount({ usd: '0.1' }), RangeError);
  assert.equal(parseBoostUsd('0.25'), 0.25);
  assert.equal(parseBoostUsd(0.25), 0.25);
});

test('only plain decimal amounts are read', () => {
  for (const odd of ['0x10', '1e2', '0b11']) assert.throws(() => parseBoostUsd(odd), (e) => e instanceof RangeError && e.message.includes('--usd'), odd);
  assert.equal(parseBoostUsd('12.5'), 12.5);
  assert.equal(parseBoostUsd('500'), 500);
  assert.equal(parseBoostAmount({ usd: '20' }).totalUsd, 20);
});
