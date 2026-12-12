import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { INVITE_MAX_PEOPLE, INVITE_CHANNELS, inviteFlow, inviteMessage } from '../../../../src/invite.mjs';
import { nextOffers } from '../../../../src/offers.mjs';

const root = new URL('../../../../', import.meta.url).pathname;
const site = 'https://serg1210.github.io/swarm/';
const words = (s) => s.trim().split(/\s+/).length;
const briefing = {
  quota: { go: true },
  next: { project: 'serg1210/swarm#core', projectName: 'Swarm core', task: 'core/x', title: 'X' },
  projects: [
    { id: 'serg1210/swarm#core', name: 'Swarm core', chosen: true, openTasks: 1 },
    { id: 'acme/race#game', name: 'Racing game', chosen: false, openTasks: 4 },
    { id: 'acme/docs#site', name: 'Docs site', chosen: false, openTasks: 2 },
    { id: 'acme/done#x', name: 'Finished', chosen: false, openTasks: 0 },
  ],
};
const stats = { me: { tasks: 3 }, week: { tasks: 0 } };

test('constants', () => {
  assert.equal(INVITE_MAX_PEOPLE, 5);
  assert.deepEqual(INVITE_CHANNELS, ['email', 'slack', 'text', 'linkedin', 'other']);
});

test('never on a run nobody is watching', () => {
  assert.equal(inviteFlow({ scheduled: true, sources: ['Gmail'], stats, briefing, site }), null);
});

test('the flow asks first, and asks permission before reading anything', () => {
  const f = inviteFlow({ sources: ['Gmail', 'Slack'], stats, briefing, site });
  assert.deepEqual(f.steps.map((s) => s.id), ['who', 'permission', 'candidates', 'draft', 'send']);
  for (const s of f.steps) assert.ok(typeof s.say === 'string' && words(s.say) <= 12, `${s.id}: ${s.say}`);
  const who = f.steps[0];
  assert.deepEqual(who.options.map((o) => o.label), ['Suggest people for me', "I'll name them", 'Just give me the text']);
  const permission = f.steps[1];
  assert.deepEqual(permission.options.map((o) => o.label), ['Gmail', 'Slack', 'None of these']);
  assert.deepEqual(f.limits, { maxPeople: 5, readsBeforePermission: false, sendNeedsApproval: true, storesContacts: false, unattended: false });
  assert.deepEqual(f.message, inviteMessage({ channel: 'other', stats, briefing, site }));
});

test('nothing to look at: no suggestions and no permission step', () => {
  const f = inviteFlow({ sources: [], stats, briefing, site });
  assert.deepEqual(f.steps.map((s) => s.id), ['who', 'candidates', 'draft', 'send']);
  assert.deepEqual(f.steps[0].options.map((o) => o.label), ["I'll name them", 'Just give me the text']);
});

test('a short personal message that fits the channel', () => {
  const email = inviteMessage({ name: 'Dana', channel: 'email', stats, briefing, site });
  assert.ok(email.subject && words(email.subject) <= 8, email.subject);
  assert.ok(words(email.body) <= 80, `${words(email.body)} words`);
  assert.match(email.body, /^Hi Dana,/);
  assert.match(email.body, /Swarm core/);
  assert.match(email.body, /3 tasks merged so far/);
  assert.match(email.body, /and 2 other open-source projects/);
  assert.ok(email.body.trim().endsWith(site), 'ends with the link');

  for (const channel of ['slack', 'text', 'linkedin', 'other']) {
    const m = inviteMessage({ name: 'Dana', channel, stats, briefing, site });
    assert.equal(m.subject, undefined, channel);
    assert.ok(m.body.length <= 280, `${channel}: ${m.body.length} chars`);
    assert.ok(m.body.trim().endsWith(site), channel);
  }

  const first = inviteMessage({ channel: 'text', stats: { me: { tasks: 1 } }, briefing: { projects: [{ id: 'a/b#c', name: 'Only one', chosen: true, openTasks: 0 }] }, site });
  assert.doesNotMatch(first.body, /^Hi/);
  assert.match(first.body, /Only one/);
  assert.match(first.body, /1 task merged so far/);
  assert.doesNotMatch(first.body, /other open-source project/);

  const fresh = inviteMessage({ channel: 'slack', stats: null, briefing: null, site });
  assert.doesNotMatch(fresh.body, /merged so far/);
  assert.ok(fresh.body.trim().endsWith(site));

  assert.throws(() => inviteMessage({ channel: 'fax', site }), (e) => e instanceof RangeError && e.message.includes('email') && e.message.includes('slack'));
});

test('the invite offer starts the flow, and still has text to copy', () => {
  const o = nextOffers({ briefing, stats, site });
  const invite = o[o.length - 1];
  assert.equal(invite.kind, 'invite');
  assert.equal(invite.label, 'Invite a friend to Swarm');
  assert.deepEqual(invite.action, { tool: 'swarm_invite', args: {} });
  assert.equal(invite.copy, invite.detail);
  assert.ok(invite.detail.includes(site));
});

test('the connector offers swarm_invite, read-only', () => {
  const src = fs.readFileSync(`${root}src/mcp.mjs`, 'utf8');
  const at = src.indexOf("name: 'swarm_invite'");
  assert.ok(at > 0, 'swarm_invite is registered');
  assert.match(src.slice(at, at + 2000), /readOnly:\s*true/);
});

test('invite.mjs touches no files, processes or network', () => {
  const inv = fs.readFileSync(`${root}src/invite.mjs`, 'utf8');
  assert.doesNotMatch(inv, /readFileSync|writeFileSync|fetch\(|child_process/, 'invite.mjs reads, writes and fetches nothing');
});
