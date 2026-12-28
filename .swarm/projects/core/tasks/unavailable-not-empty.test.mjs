import test from 'node:test';
import assert from 'node:assert/strict';
import { projectCard, projectLayers, trailerFrames } from '../../../../site/project-list.mjs';

const text = (html) => String(html).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const project = {
  id: 'demo', key: 'acme/demo#demo', repo: 'acme/demo', name: 'Demo', vision: 'A demo.', tasks: [], milestones: [],
  available: true, merged: 0, open: 0, working: 0, review: 0, current: null, sessions: [], pace: null, spend: null, stats: {},
};
const unread = { ...project, available: false, availabilityKnown: false, reviewsUnknown: true, offline: true };
const cell = (p) => text(/<span class="cap">([\s\S]*?)<\/td>/.exec(projectCard(p))[1]);
const page = (p, active) => text(projectLayers(p, { active }));
const slide = (p) => trailerFrames(p).find(([name]) => name === 'Progress')[1];
const guess = /No tasks|No versions|0 of 0|Waiting for current activity/;

test('a project that could not be read never claims to be empty', () => {
  const views = { card: cell(unread), overview: page(unread, 'Overview'), tasks: page(unread, 'Tasks'),
    versions: page(unread, 'Versions'), trailer: slide(unread) };
  for (const [name, view] of Object.entries(views)) {
    assert.match(view, /Project data unavailable/, name);
    assert.doesNotMatch(view, guess, name);
  }
});

test('a project that was read and has no tasks says so without zero counts', () => {
  for (const view of [cell(project), slide(project)]) {
    assert.match(view, /No tasks yet/);
    assert.doesNotMatch(view, /0 of 0|\b0 (open|working|with)\b|unavailable/);
  }
  assert.doesNotMatch(page(project, 'Tasks'), /0 of 0|unavailable/);
});

test('a project with tasks keeps its counts', () => {
  const busy = { ...project, merged: 1, open: 1, tasks: [
    { ref: 'demo/a', title: 'First', state: 'm' }, { ref: 'demo/b', title: 'Second', state: 'o' }] };
  assert.match(page(busy, 'Overview'), /1 of 2 tasks done/);
  assert.equal(slide(busy), '1 of 2 tasks done, 0 in review');
  assert.match(cell(busy), /1 of 2 done/);
  assert.doesNotMatch(page(busy, 'Tasks'), /data unavailable|No tasks/i);
});
