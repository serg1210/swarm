import test from 'node:test';
import assert from 'node:assert/strict';
import { nextOffers } from '../src/offers.mjs';
import { buildBriefing } from '../src/briefing.mjs';

const site = 'https://serg1210.github.io/swarm/';
const briefing = (over = {}) => ({
  quota: { go: true },
  next: { project: 'serg1210/swarm#gtm', projectName: 'Swarm GTM harness', task: 'gtm/review-rubrics', title: 'Write per-channel review rubrics for copy', outcome: null },
  projects: [
    { id: 'serg1210/swarm#gtm', name: 'Swarm GTM harness', chosen: true, openTasks: 2 },
    { id: 'serg1210/other#x', name: 'Closed project', chosen: false, openTasks: 3, canSubmit: false },
    { id: 'acme/race#game', name: 'Racing game for everyone', chosen: false, openTasks: 4 },
  ],
  ...over,
});
const words = (s) => s.split(/\s+/).length;

test('full set: three offers, then the invite', () => {
  const o = nextOffers({ briefing: briefing(), stats: { week: { tasks: 5 }, me: { tasks: 3 } }, site });
  assert.deepEqual(o.map((x) => x.kind), ['another', 'boost', 'explore', 'invite']);
  assert.equal(o[0].label, 'Do one more');
  assert.equal(o[0].detail, 'Write per-channel review rubrics for copy');
  assert.deepEqual(o[0].action, { tool: 'swarm_donate', args: { intent: 'donate', repo: 'serg1210/swarm', project: 'gtm', task: 'gtm/review-rubrics', max_tasks: 1 } });
  assert.equal(o[1].label, 'Boost Swarm GTM harness');
  assert.deepEqual(o[1].choices.map((c) => c.label), ['$5', '$20', '$50', 'No limit']);
  assert.deepEqual(o[1].choices[0].action, { tool: 'swarm_donate', args: { intent: 'donate', boost_usd: 5, repo: 'serg1210/swarm', project: 'gtm' } });
  assert.deepEqual(o[1].choices[3].action, { tool: 'swarm_donate', args: { intent: 'donate', boost_unlimited: true, repo: 'serg1210/swarm', project: 'gtm' } });
  assert.equal(o[2].label, 'Try Racing game for…: 4 open');
  assert.deepEqual(o[2].action, { tool: 'swarm_choose', args: { repo: 'acme/race#game' } });
  assert.equal(o[3].label, 'Invite a friend to Swarm');
  assert.equal(o[3].detail, `I've had 3 tasks merged into open source with my leftover Claude quota. Join me: ${site}`);
  assert.equal(o[3].copy, o[3].detail);
  assert.deepEqual(o[3].action, { tool: 'swarm_invite', args: {} });
  for (const x of o) assert.ok(words(x.label) <= 7, x.label);
});

test('the full task title explains the action, and the milestone fills a free slot', () => {
  const b = briefing({ projects: [] });
  b.next.outcome = 'Copy reviewers agree on what good looks like';
  const o = nextOffers({ briefing: b, stats: { week: { tasks: 1 }, me: { tasks: 1 } }, site, boostChoices: [10, 120] });
  assert.deepEqual(o.map((x) => x.kind), ['another', 'boost', 'milestone', 'invite']);
  assert.equal(o[0].detail, b.next.title);
  assert.equal(o[1].label, 'Boost Swarm GTM harness');
  assert.deepEqual(o[1].choices.map((c) => c.action.args.boost_usd ?? 'none'), [10, 120, 'none']);
  assert.equal(o[2].label, 'Swarm merged 1 task this week');
  assert.deepEqual(o[2].action, { open: site });
  assert.equal(o[3].detail, `I've had 1 task merged into open source with my leftover Claude quota. Join me: ${site}`);
});

test('no quota, nothing open: still somewhere to go', () => {
  const o = nextOffers({ briefing: briefing({ quota: { go: false }, next: null }), site });
  assert.deepEqual(o.map((x) => x.kind), ['explore', 'invite']);
  assert.equal(o[1].detail, `I'm putting my leftover Claude quota to work on open source with Swarm. Join me: ${site}`);
  const bare = nextOffers({ briefing: { quota: { go: false }, next: null, projects: [] } });
  assert.deepEqual(bare.map((x) => x.kind), ['invite']);
  assert.match(bare[0].detail, /https:\/\/serg1210\.github\.io\/swarm\//);
  const noQuota = nextOffers({ briefing: briefing({ quota: { go: false } }), site });
  assert.deepEqual(noQuota.map((x) => x.kind), ['boost', 'explore', 'invite'], 'a boost does not need leftover quota');
});

test('the briefing carries its offers', () => {
  const b = buildBriefing({
    decision: { go: true },
    registry: [],
    chosen: ['acme/tools#core'],
    tasksByRepo: { 'acme/tools': [{ project: 'core', projectName: 'Acme core', ref: 'core/a', title: 'Do a thing', size: 'S', state: 'open' }] },
    now: new Date('2026-11-17T20:00:00Z'),
  });
  assert.ok(Array.isArray(b.after));
  assert.deepEqual(b.after.map((x) => x.kind), ['another', 'boost', 'invite']);
  assert.equal(b.after[0].detail, 'Do a thing');
});

test('invites keep the contact lookup optional and fit long names on a phone', async () => {
  const { inviteFlow, inviteMessage } = await import('../src/invite.mjs');
  assert.equal(inviteFlow({ scheduled: true, sources: ['Email'] }), null);
  const plain = inviteFlow();
  assert.deepEqual(plain.steps.map(s => s.id), ['who', 'candidates', 'draft', 'send']);
  assert.equal(plain.limits.storesContacts, false);
  assert.equal(plain.limits.sendNeedsApproval, true);
  const context = briefing();
  context.next.projectName = '🐝'.repeat(90);
  const args = { name: '🐝'.repeat(99), stats: { me: { tasks: 12 } }, briefing: context, site };
  const text = inviteMessage({ ...args, channel: 'text' });
  assert.ok(text.body.length <= 280);
  assert.ok(text.body.endsWith(site));
  assert.equal(text.subject, undefined);
  assert.throws(() => inviteMessage({ channel: 'fax' }), RangeError);
});

test('source permission labels preserve the full name even when only the end differs', async () => {
  const { inviteFlow } = await import('../src/invite.mjs');
  const sources = ['Seattle', 'Austin'].map(city => 'Chat logs from the weekly team standup with my colleagues in ' + city);
  const options = inviteFlow({ sources }).steps.find(step => step.id === 'permission').options;
  assert.deepEqual(options.map(o => o.label), [...sources, 'None of these']);
});
