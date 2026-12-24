import test from 'node:test';
import assert from 'node:assert/strict';
import { ago } from '../../../../site/pace.mjs';

test('a value that is not a finite number shows no time', () => {
  for (const v of [NaN, Infinity, Math.floor((Date.now() - Date.parse('not a date')) / 60000)]) {
    assert.equal(ago(v), null, String(v));
  }
});

test('valid values keep their wording', () => {
  assert.equal(ago(null), null);
  assert.equal(ago(0), 'just now');
  assert.equal(ago(5), '5 min ago');
  assert.equal(ago(90), '1 h ago');
  assert.equal(ago(3 * 1440), '3 days ago');
});
