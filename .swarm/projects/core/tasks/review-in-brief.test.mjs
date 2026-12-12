import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBriefing } from '../../../../src/briefing.mjs';

test('waiting review count respects project choice, access, quota and open work', () => {
  const make = (n, opts = {}) => buildBriefing({
    registry: ['a', 'b', 'c'].map(project => ({ repo: 'org/r', name: project, project })),
    chosen: ['org/r#a', 'org/r#b'], tasksByRepo: { 'org/r': [] }, decision: { go: true },
    activity: { 'org/r#a': { finishing: n }, 'org/r#b': { finishing: 1 }, 'org/r#c': { finishing: 8 } }, ...opts,
  });
  assert.equal(make(0).text.at(-1), '1 submission awaiting review');
  assert.equal(make(2).text.at(-1), '3 submissions awaiting review');
  assert.equal(make(-1).text.at(-1), '1 submission awaiting review');
  assert.equal(make(2).willRun, false);
  for (const opts of [{ decision: { go: false } }, { access: { 'org/r': { ok: false } } },
    { tasksByRepo: { 'org/r': [{ project: 'a', ref: 'a/t', title: 'New work', size: 'S', state: 'open' }] } }]) {
    assert.doesNotMatch(make(3, opts).text.join(' '), /awaiting review/);
  }
});
