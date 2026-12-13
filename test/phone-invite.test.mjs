import test from 'node:test';
import assert from 'node:assert/strict';
import { inviteMessage, INVITE_CHANNELS } from '../src/invite.mjs';
import { SITE } from '../src/offers.mjs';

const briefing = { next: { project: 'a/b#core', projectName: 'Swarm core' }, projects: [{ id: 'a/b#core', name: 'Swarm core', chosen: true, openTasks: 3 }] };

test('every official invitation says a phone or browser check needs no install', () => {
  for (const channel of INVITE_CHANNELS) {
    const { body } = inviteMessage({ name: 'Sam', channel, stats: { me: { tasks: 2 } }, briefing });
    assert.match(body, /phone or browser with nothing to install/);
    assert.match(body, /Swarm core/);
    assert.match(body, /2 tasks merged so far/);
    assert.ok(body.endsWith(SITE));
    if (channel !== 'email') assert.ok(body.length <= 280, `${channel}: ${body.length}`);
  }
});

test('long names and projects fall back to a short text that still says no install', () => {
  const others = Array.from({ length: 12 }, (_, i) => ({ id: 'o/p' + i, name: 'P' + i, openTasks: 1 }));
  const long = { next: { project: 'a/b#x', projectName: 'Project '.repeat(10) }, projects: others };
  const full = inviteMessage({ name: 'Alexandrina Montgomery-Smythe', channel: 'email', stats: { me: { tasks: 12 } }, briefing: long }).body;
  assert.ok(full.length > 280, 'the full text is too long for a short channel');
  const { body } = inviteMessage({ name: 'Alexandrina Montgomery-Smythe', channel: 'text', stats: { me: { tasks: 12 } }, briefing: long });
  assert.ok(body.length <= 280, String(body.length));
  assert.match(body, /12 other open-source projects/);
  assert.ok(body.endsWith(SITE));
  assert.match(body, /phone|browser/);
  assert.match(body, /nothing to install/);
});

test('a custom site never promises a phone check', () => {
  const site = 'https://example.org/';
  for (const channel of INVITE_CHANNELS) {
    const { body } = inviteMessage({ channel, site, briefing });
    assert.doesNotMatch(body, /phone|browser|install/i);
    assert.ok(body.endsWith(site));
  }
});
