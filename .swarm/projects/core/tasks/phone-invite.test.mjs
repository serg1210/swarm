import test from 'node:test';
import assert from 'node:assert/strict';
import { inviteMessage, INVITE_CHANNELS, inviteFlow } from '../../../../src/invite.mjs';

test('default messages invite a phone check and preserve privacy and the destination', () => {
  const site = 'https://serg1210.github.io/swarm/';
  for (const channel of INVITE_CHANNELS) {
    const { body } = inviteMessage({ name: 'Sam', channel, stats: { me: { tasks: 2 } } });
    assert.match(body, /phone|browser/i);
    assert.match(body, /(?:no|without)(?: an| any)? (?:install|download|setup)|nothing to install/i);
    assert.ok(body.endsWith(site));
    assert.match(body, /2 tasks merged/);
    if (channel !== 'email') assert.ok(body.length <= 280);
  }
  assert.doesNotMatch(inviteMessage({ site: 'https://example.org/' }).body, /phone|browser/i);
  assert.equal(inviteFlow({ scheduled: true }), null);
});
