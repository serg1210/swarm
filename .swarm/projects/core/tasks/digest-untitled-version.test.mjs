import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyDigest } from '../../../../src/digest.mjs';

const now = new Date('2026-12-10T12:00:00Z');
const receipts = [{ project: 'core', task: 'a', signer: { handle: 'amy' }, ts: '2026-12-10T08:00:00Z' }];
const project = (milestones) => [{ id: 'core', name: 'Core', tasks: [{ id: 'a', title: 'Do A' }], milestones }];

test('a version without a title is named by its id', () => {
  const md = dailyDigest({ now, receipts, projects: project([{ id: 'v1', tasks: ['a'] }]) });
  assert.match(md, /^v1: 1 task today$/m);
  assert.doesNotMatch(md, /^: /m, 'no line may start with a bare colon');
});

test('a titled version keeps its escaped title', () => {
  const md = dailyDigest({ now, receipts, projects: project([{ id: 'v1', title: 'Beta *one*', tasks: ['a'] }]) });
  assert.match(md, /^Beta \\\*one\\\*: 1 task today$/m);
});
