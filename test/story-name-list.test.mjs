import test from 'node:test';
import assert from 'node:assert/strict';
import { whoBuildsWhat } from '../site/story.mjs';

const tasks = [{ ref: 'core/a', title: 'Write the glossary' }];
const now = new Date('2026-12-10T00:00:00Z');
const shipped = (...handles) => handles.map((handle) => ({ task: 'core/a', handle, ts: '2026-12-09T00:00:00Z' }));
const pulls = (...who) => who.map((w) => ({ ref: 'core/a', who: w }));
const claims = pulls;

test('open pull requests join two people with "and" and three with commas then "and"', () => {
  assert.equal(whoBuildsWhat({ tasks, pulls: pulls('alice', 'bob'), now })[0].text,
    'alice and bob have open pull requests for "Write the glossary"');
  assert.equal(whoBuildsWhat({ tasks, pulls: pulls('alice', 'bob', 'carol'), now })[0].text,
    'alice, bob and carol have open pull requests for "Write the glossary"');
});

test('shipped work joins the last name with "and"', () => {
  assert.equal(whoBuildsWhat({ tasks, receipts: shipped('alice', 'bob'), now })[0].text,
    'alice and bob shipped "Write the glossary"');
  assert.equal(whoBuildsWhat({ tasks, receipts: shipped('alice', 'bob', 'carol', 'dani'), now })[0].text,
    'alice, bob, carol and dani shipped "Write the glossary"');
});

test('one-person and working-agent lines are unchanged', () => {
  assert.equal(whoBuildsWhat({ tasks, receipts: shipped('alice'), now })[0].text, 'alice shipped "Write the glossary"');
  assert.equal(whoBuildsWhat({ tasks, pulls: pulls('alice'), now })[0].text, 'alice has an open pull request for "Write the glossary"');
  assert.equal(whoBuildsWhat({ tasks, claims: claims('alice'), now })[0].text, 'alice\'s agent is working on "Write the glossary"');
  assert.equal(whoBuildsWhat({ tasks, claims: claims('alice', 'bob'), now })[0].text,
    'alice\'s agent is working on "Write the glossary" together with bob\'s agent');
  assert.equal(whoBuildsWhat({ tasks, claims: claims('alice', 'bob', 'carol'), now })[0].text,
    'alice\'s, bob\'s and carol\'s agents are working on "Write the glossary"');
});
