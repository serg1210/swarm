import test from 'node:test';
import assert from 'node:assert/strict';
import { elapsed } from '../site/stream.mjs';
import { agentLine } from '../site/project-list.mjs';

test('the elapsed counter uses the update time and the agent line shows its whole status, escaped', () => {
  const at = new Date(0).toISOString();
  assert.equal(elapsed(at, -1), '0s');
  assert.equal(elapsed(at, 59000), '59s');
  assert.equal(elapsed(at, 61000), '1m 01s');
  assert.equal(elapsed('invalid', 1000), '');
  const entry = { ref: 'core/jobs', who: 'A', status: '<script>text', key: 'key', step: 3, total: 4, at };
  const html = agentLine(entry, 'Task');
  assert.match(html, /<b>A<\/b> is working on Task<span class="sub">&lt;script&gt;text /);
  assert.match(html, /<time aria-live="off" title="Time since the last update" datetime="1970-01-01T00:00:00.000Z" data-at="1970-01-01T00:00:00.000Z"><\/time>/);
  assert.doesNotMatch(html, /class="spin"|aria-hidden/);
  assert.match(html, /step 3 of 4/);
  assert.doesNotMatch(html, /<script>/);
});
