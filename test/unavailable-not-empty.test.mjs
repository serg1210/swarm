import test from 'node:test';
import assert from 'node:assert/strict';
import { projectCard, projectLayers, tabs } from '../site/project-list.mjs';

const read = {
  id: 'app', key: 'org/app#app', repo: 'org/app', name: 'App', vision: 'An app.', tasks: [], milestones: [],
  available: true, availabilityKnown: true, merged: 0, open: 0, working: 0, review: 0, current: null, sessions: [], stats: {},
};
const unread = { ...read, available: false, availabilityKnown: false, reviewsUnknown: true, offline: true };

test('each view of an unread project says its data is unavailable instead of guessing', () => {
  assert.match(projectCard(unread), /Data unavailable/);
  for (const active of tabs) {
    const html = projectLayers(unread, { active });
    assert.match(html, /<p class="start">Project data is unavailable\. Check again later\.<\/p>/, active);
    assert.doesNotMatch(html, /No tasks|No versions|tasks done|id="work"|id="cmd"/, active);
  }
});

test('an empty project that was read is empty, even while its activity is unknown', () => {
  for (const p of [read, { ...read, availabilityKnown: false, reviewsUnknown: true }, { ...read, available: undefined }]) {
    assert.match(projectCard(p), /No tasks yet/);
    assert.match(projectLayers(p, {}), /No tasks yet\./);
    assert.doesNotMatch(projectLayers(p, {}), /unavailable|0 of 0/);
  }
});

test('a project that has tasks keeps them when its activity is unknown', () => {
  const kept = { ...unread, available: true, merged: 1, tasks: [{ ref: 'app/a', title: 'First', state: 'm' }, { ref: 'app/b', title: 'Second', state: 'u' }] };
  assert.match(projectLayers(kept, {}), /1 of 2 tasks done/);
  assert.match(projectLayers(kept, { active: 'Versions' }), /No versions planned\./);
});
