import test from 'node:test';
import assert from 'node:assert/strict';
import { projectCard, projectLayers, trailerFrames } from '../site/project-list.mjs';

const read = {
  id: 'app', key: 'org/app#app', repo: 'org/app', name: 'App', vision: 'An app.', tasks: [], milestones: [],
  available: true, availabilityKnown: true, merged: 0, open: 0, working: 0, review: 0, current: null, sessions: [], stats: {},
};
const unread = { ...read, available: false, availabilityKnown: false, reviewsUnknown: true, offline: true };
const progress = p => trailerFrames(p)[1];
const count = (html, words) => html.split(words).length - 1;

test('each view of an unread project says its data is unavailable instead of guessing', () => {
  assert.match(projectCard(unread), /<span class="cap"><span>Project data unavailable<\/span>/);
  for (const active of ['Overview', 'Tasks', 'Versions']) {
    const html = projectLayers(unread, { active });
    assert.match(html, /<p class="start">Project data unavailable\./, active);
    assert.doesNotMatch(html, /No tasks|No versions|0 of 0/, active);
  }
  assert.deepEqual(progress(unread), ['Progress', 'Project data unavailable']);
  assert.equal(count(projectCard(unread), '—'), 4, 'the unknown counts stay');
});

test('an empty project that was read is empty, even while its activity is unknown', () => {
  for (const p of [read, { ...read, availabilityKnown: false, reviewsUnknown: true }, { ...read, available: undefined }]) {
    assert.deepEqual(progress(p), ['Progress', 'No tasks yet']);
    assert.match(projectCard(p), /<span class="cap"><span>No tasks yet<\/span>/);
  }
});

test('a project that has tasks keeps them when its data is no longer available', () => {
  const kept = { ...unread, merged: 1, tasks: [{ ref: 'app/a', title: 'First', state: 'm' }, { ref: 'app/b', title: 'Second', state: 'u' }] };
  assert.deepEqual(progress(kept), ['Progress', '1 of 2 tasks done']);
  assert.match(projectCard(kept), /1 of 2 done<\/span><span>Data unavailable/);
  assert.match(projectLayers(kept, { state: 'm' }), /First/);
  assert.match(projectLayers(kept, { active: 'Versions' }), /No versions planned\./);
  assert.doesNotMatch(projectLayers(kept, {}), /id="cmd"|id="work"/);
});
