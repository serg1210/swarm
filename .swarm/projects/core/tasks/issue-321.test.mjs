import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBriefing } from '../../../../src/briefing.mjs';

const context = {
  registry: [{ repo: 'org/r', name: 'Example', project: 'p' }],
  chosen: ['org/r#p'], tasksByRepo: { 'org/r': [] },
  activity: { 'org/r#p': { finishing: 3 } },
  now: new Date('2026-12-16T10:00:00Z'),
};
const next = { 'org/r': [{ project: 'p', ref: 'p/task', title: 'Open task', size: 'S', state: 'open' }] };

function check(waiting, opts, notice) {
  const input = { ...context, ...opts };
  const baseline = buildBriefing({ ...input, waiting: 0 });
  const result = buildBriefing({ ...input, waiting });
  const original = result.text.filter(line => line !== notice);
  assert.deepEqual({ ...result, text: original }, { ...baseline, waiting });
  assert.equal(result.text.length, baseline.text.length + 1);
}

test('separate local work from submitted pull requests', () => {
  check(1, {}, '1 task still local, awaiting GitHub');
  assert.ok(buildBriefing({ ...context, waiting: 1 }).text.includes('3 submissions awaiting review'));
});

test('retain a local warning with no quota and when work is available or blocked', () => {
  for (const opts of [
    { decision: { go: false } },
    { tasksByRepo: next },
    { tasksByRepo: next, access: { 'org/r': { ok: false, reason: 'offline' } } },
  ]) check(12, opts, '12 tasks still local, awaiting GitHub');
});

test('no false warning for absent, zero or invalid counts', () => {
  const baseline = buildBriefing(context).text;
  assert.ok(baseline.every(line => !line.includes('still local')));
  for (const waiting of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, Infinity, NaN, '1', null]) {
    assert.deepEqual(buildBriefing({ ...context, waiting }).text, baseline);
  }
});
