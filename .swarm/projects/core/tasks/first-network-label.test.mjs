import test from 'node:test';
import assert from 'node:assert/strict';
import { renderFirst } from '../../../../src/first.mjs';

test('an offline preview says so and the online warning stays visible', () => {
  const p = { repo: 'org/app', task: 'core/fix', size: 'S', title: 'Fix', paths: ['src/a'], checks: ['test'], start: 'start exactly once' };
  const offline = renderFirst({ ...p, network: false });
  assert.match(offline, /Verification network off/);
  assert.ok(offline.endsWith(p.start));
  const online = renderFirst({ ...p, network: true });
  assert.match(online, /requests network access/);
  for (const text of [online, renderFirst(p), renderFirst({ task: null, reason: 'Empty' })]) {
    assert.doesNotMatch(text, /Verification network off/);
  }
});
