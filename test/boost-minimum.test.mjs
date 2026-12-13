import test from 'node:test';
import assert from 'node:assert/strict';
import { BOOST_MAX_USD, BOOST_MIN_USD, nextRunBudget, parseBoostUsd, parseBoostAmount } from '../src/boost.mjs';

const named = (e) => e instanceof RangeError && e.message.includes('--usd');

test('a boost too small to start one run is refused with the minimum', () => {
  for (const tiny of ['0.1', '0.24', '0.249', 0.01, 0.2499]) {
    assert.throws(() => parseBoostUsd(tiny), (e) => named(e) && e.message.includes('$0.25'), String(tiny));
  }
  assert.throws(() => parseBoostAmount({ usd: '0.1' }), (e) => named(e) && e.message.includes('0.25'));
  assert.equal(parseBoostUsd('0.25'), 0.25);
  assert.equal(parseBoostUsd(0.25), 0.25);
  // The smallest accepted amount really starts a run.
  assert.equal(nextRunBudget(parseBoostUsd('0.25'), 0), BOOST_MIN_USD);
});

test('only plain decimal text is read as an amount', () => {
  for (const odd of ['0x10', '1e2', '0b11', '0o7', '.5', '5.', '+5', '-5', ' 5', '5 ', '5\n', '1_000', 'Infinity', '5,00']) {
    assert.throws(() => parseBoostUsd(odd), named, JSON.stringify(odd));
  }
  assert.equal(parseBoostUsd('5'), 5);
  assert.equal(parseBoostUsd('12.5'), 12.5);
  assert.equal(parseBoostUsd('007'), 7);
  assert.equal(parseBoostAmount({ usd: '20' }).totalUsd, 20);
});

test('the cap and numeric input are unchanged', () => {
  assert.equal(parseBoostUsd(String(BOOST_MAX_USD)), BOOST_MAX_USD);
  assert.equal(parseBoostUsd(12.5), 12.5);
  for (const big of ['500.01', 750]) {
    assert.throws(() => parseBoostUsd(big), (e) => e instanceof RangeError && e.message.includes('500') && e.message.includes('--unlimited'), String(big));
  }
});
