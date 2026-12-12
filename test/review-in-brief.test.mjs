import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBriefing } from '../src/briefing.mjs';

const registry = ['a', 'b', 'c'].map((project) => ({ repo: 'org/r', project, name: project }));
const make = (activity, opts = {}) =>
  buildBriefing({ registry, chosen: ['org/r#a', 'org/r#b'], tasksByRepo: { 'org/r': [] }, decision: { go: true }, activity, ...opts });

test('counts submissions awaiting review in chosen projects when nothing is open', () => {
  const b = make({ 'org/r#a': { finishing: 2 }, 'org/r#b': { finishing: 1 }, 'org/r#c': { finishing: 8 } });
  assert.equal(b.text.at(-1), '3 submissions awaiting review');
  assert.deepEqual(b.steps, b.text.slice(0, -1));
  assert.equal(b.willRun, false);
  assert.equal(b.next, null);
  assert.equal(make({ 'org/r#a': { finishing: 1 } }).text.at(-1), '1 submission awaiting review');
});

test('ignores counts that are not positive integers', () => {
  const b = make({ 'org/r#a': { finishing: -4 }, 'org/r#b': { finishing: 1.5 } });
  assert.deepEqual(b.text, b.steps);
  assert.equal(make({ 'org/r#a': { finishing: '3' }, 'org/r#b': { finishing: 2 } }).text.at(-1), '2 submissions awaiting review');
});

test('leaves the text alone when quota, access, reachability or open work rule it out', () => {
  const activity = { 'org/r#a': { finishing: 3 } };
  const cases = [
    { decision: { go: false } },
    { access: { 'org/r': { ok: false, reason: 'no push' } } },
    { tasksByRepo: { 'org/r': { error: 'offline' } } },
    { tasksByRepo: { 'org/r': [{ project: 'a', ref: 'a/t', title: 'New work', size: 'S', state: 'open' }] } },
    { chosen: ['org/r#c'] },
  ];
  for (const opts of cases) {
    const b = make(activity, opts);
    assert.doesNotMatch(b.text.join(' '), /awaiting review/);
  }
});
