import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (name) => fs.readFileSync(new URL('../../../../docs/' + name, import.meta.url), 'utf8');
const guide = read('PROJECT-GUIDE.md');
const flat = (text) => text.replace(/\s+/g, ' ');
const start = guide.slice(guide.indexOf('**Choose a starting point**'), guide.indexOf('## 1. '));
const publish = guide.slice(guide.indexOf('## 4. '), guide.indexOf('## 5. '));
const entry = flat(start.split(/^- /m).find((part) => /^\*\*New project/.test(part)) ?? '');
const step = flat(publish.split(/^(?=\d+\. )/m).find((part) => part.startsWith('2. ')) ?? '');
const OPEN = /swarm adopt \S+ --open-pr/;

test('a new project starts with the setup pull request, before any project file', () => {
  assert.match(entry, OPEN, 'the New project entry names the command');
  assert.match(entry, /\.swarm\/projects/, 'it names the files that must not be there yet');
  assert.match(entry, /\bbefore\b|\bfirst\b/i, 'it gives the order');
  assert.match(entry, /vision/i);
  assert.match(entry, /milestone/i);
  assert.match(entry, /public/i, 'setup reads public repositories only');
  assert.match(entry, /\btests?\b/i, 'setup needs a test command');
  assert.match(entry, /\(#2-build-a-one-task-pilot\)/, 'the local example is still linked');
});

test('step 2 of publishing uses both commands, in order, and still covers a hand-written project', () => {
  assert.match(step, OPEN, 'step 2 names the setup command');
  assert.match(step, /swarm adopt \S+ --require-checks/, 'step 2 names the command that requires the checks');
  assert.ok(step.search(OPEN) < step.search(/--require-checks/), 'setup comes before requiring the checks');
  assert.match(step, /\bmerg/i, 'the checks are required after the merge');
  assert.match(step, /workflows/i);
  assert.match(step, /\(ADOPTING\.md#set-up-ci\)/, 'the manual route is still linked');
  assert.match(step, /\(ADOPTING\.md#give-contributors-a-starting-point\)/, 'the start-here link stays');
});

test('the guide links to the setup section, and its links into ADOPTING.md resolve', () => {
  assert.match(entry + step, /\(ADOPTING\.md#open-a-setup-pull-request\)/);
  const slugs = new Set([...read('ADOPTING.md').matchAll(/^#+ (.+)$/gm)].map((m) => m[1].toLowerCase().replace(/[^a-z0-9 -]/g, '').replace(/ /g, '-')));
  for (const [, anchor] of guide.matchAll(/\(ADOPTING\.md#([^)]+)\)/g)) assert.ok(slugs.has(anchor), 'ADOPTING.md#' + anchor);
});

test('the other starting points, steps and sections stay', () => {
  for (const name of ['Existing repository.', 'New project.', 'Already serving contributors.']) assert.ok(start.includes('**' + name + '**'), name);
  assert.equal(publish.match(/^\d+\. \*\*/gm)?.length, 7);
  assert.deepEqual([...guide.matchAll(/^## (\d)\. /gm)].map((m) => m[1]), ['1', '2', '3', '4', '5', '6', '7']);
  assert.ok(guide.includes('**`.swarm/projects/catalog/project.json`**'));
});
