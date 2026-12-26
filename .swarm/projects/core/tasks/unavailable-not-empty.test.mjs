import test from 'node:test';
import assert from 'node:assert/strict';
import { projectCard, projectLayers, tabs } from '../../../../site/project-list.mjs';

const text = (html) => String(html).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const project = {
  id: 'demo', key: 'acme/demo#demo', repo: 'acme/demo', name: 'Demo', vision: 'A demo.', tasks: [], milestones: [],
  available: true, merged: 0, open: 0, working: 0, review: 0, current: null, sessions: [], pace: null, spend: null, stats: {},
};
const unread = { ...project, available: false, availabilityKnown: false, reviewsUnknown: true, offline: true };
const guess = /No (open |merged )?tasks|No versions|0 of 0|Waiting for current activity/;

test('a project that could not be read never claims to be empty', () => {
  assert.match(text(projectCard(unread)), /Data unavailable/);
  assert.doesNotMatch(text(projectCard(unread)), guess);
  for (const active of tabs) {
    const page = text(projectLayers(unread, { active }));
    assert.match(page, /Project data is unavailable/, active);
    assert.doesNotMatch(page, guess, active);
  }
});

test('a project that was read and has no tasks says so without zero counts', () => {
  for (const view of [text(projectCard(project)), ...tabs.map(active => text(projectLayers(project, { active })))]) {
    assert.match(view, /No tasks yet/);
    assert.doesNotMatch(view, /0 of 0|\b0 (open|working|with|in)\b|unavailable/);
  }
});

test('a project with tasks keeps its counts', () => {
  const busy = { ...project, merged: 1, open: 1, tasks: [
    { ref: 'demo/a', title: 'First', state: 'm' }, { ref: 'demo/b', title: 'Second', state: 'o' }] };
  assert.match(text(projectCard(busy)), /1 open task/);
  const page = text(projectLayers(busy, { active: 'Tasks' }));
  assert.match(page, /1 of 2 tasks done/);
  assert.doesNotMatch(page, /unavailable|No tasks/);
  assert.match(text(projectLayers(busy, { active: 'Versions' })), /No versions planned\./);
});
