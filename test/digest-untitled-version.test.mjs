import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyDigest } from '../src/digest.mjs';

const now = new Date('2026-12-12T23:00:00Z');
const receipts = [{ project: 'core', task: 'a', signer: { handle: 'amy' }, ts: '2026-12-12T22:00:00Z' }];
const digest = (milestones) => dailyDigest({ now, receipts, projects: [{ id: 'core', name: 'Core', tasks: [{ id: 'a', title: 'A' }], milestones }] });

test('a version with no title, or an empty one, is named by its id', () => {
  for (const m of [{ id: 'v1', tasks: ['a'] }, { id: 'v1', title: '', tasks: ['a'] }]) {
    assert.equal(digest([m]), ['# Swarm, 2026-12-12: 1 task merged', '', '## Core', '- A (amy)', '', 'v1: 1 task today', ''].join('\n'));
  }
});

test('an untitled version id is escaped like a title, and a titled version keeps its title', () => {
  assert.match(digest([{ id: 'v_[1]', tasks: ['a'] }]), /^v\\_\\\[1\\\]: 1 task today$/m);
  assert.match(digest([{ id: 'v1', title: 'Beta', tasks: ['a'] }]), /^Beta: 1 task today$/m);
});
