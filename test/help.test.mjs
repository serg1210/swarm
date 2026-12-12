import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assistantNote, checkBoard, reportLinks, setupHelp, shareHelp } from '../site/help.mjs';
import { firstCard } from '../site/first.mjs';

test('check actual board behavior and detect wrong links, missed claims, exceptions and overflow', () => {
  const ok = checkBoard({ fits: () => true });
  assert.deepEqual(ok.map(r => r.pass), [true, true, true, true]);
  assert.equal(reportLinks(ok, false), null);
  const bad = checkBoard({ fits: () => false, claims: () => new Map() });
  assert.deepEqual(bad.map(r => r.pass), [true, false, true, false]);
  const links = reportLinks(bad, true);
  assert.match(links.existing, /issues\?q=/);
  assert.match(links.draft, /^https:\/\/github.com\/serg1210\/swarm\/issues\/new\?/);
  assert.equal(new URL(links.draft).searchParams.get('body'), links.body);
  assert.match(links.body, /narrow/);
  assert.doesNotMatch(links.body, /Shared links|Returned tasks/);
  assert.deepEqual(checkBoard({ fits: () => true, render: () => { throw Error('broken'); } }).map(r => r.pass), [false, false, false, true]);
});

test('empty and stale queues have a fallback, the AI gets only a preview of one exact task', () => {
  for (const search of ['', '?task=p/missing', '?task=invalid']) {
    assert.match(firstCard([], search), /href="#help"/);
    assert.doesNotMatch(firstCard([], search), /--task|data-preview/);
  }
  assert.throws(() => assistantNote('p/x --start now'));
  const note = assistantNote('p/real');
  assert.match(note, /first --repo serg1210\/swarm --task p\/real\n/);
  assert.match(note, /explicit approval/);
  assert.doesNotMatch(note, /--start|swarm run|--yes/);
  assert.doesNotMatch(note.split('\n')[1], /--runner/);
});

test('share a stable invitation, honor cancellation and fall back to a selectable message', async () => {
  let shared;
  const writes = [];
  const nav = { share: async msg => { shared = msg; }, clipboard: { writeText: async v => writes.push(v) } };
  await shareHelp(nav);
  assert.equal(shared.url, 'https://serg1210.github.io/swarm/#help');
  nav.share = async () => { throw { name: 'AbortError' }; };
  assert.match((await shareHelp(nav)).status, /canceled/);
  assert.equal(writes.length, 0);
  nav.share = async () => { throw Error('denied'); };
  await shareHelp(nav);
  assert.deepEqual(writes, [(await shareHelp({})).message]);
  assert.ok(writes[0].endsWith(shared.url));
});

test('a visitor can run, share, retry and copy the chosen AI request without posting anything', async () => {
  const page = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8') +
    firstCard([{ id: 'p', tasks: [{ ref: 'p/x', state: 'o', size: 'S' }] }]);
  const elements = new Map();
  for (const [, id] of page.matchAll(/ id="([\w-]+)"/g)) elements.set(id, {
    disabled: true, hidden: true,
    addEventListener(key, fn) { this[key] = fn; },
    getBoundingClientRect: () => ({ width: 100, height: 46, left: 1, right: 101 }),
    scrollWidth: 100, clientWidth: 100,
    replaceChildren(...nodes) { this.children = nodes; },
  });
  const get = id => elements.get(id);
  get('help-actions').querySelectorAll = () => [get('device-check'), get('share-help')];
  const doc = { getElementById: get, createElement: () => ({}), documentElement: { clientWidth: 360 } };
  const writes = [];
  setupHelp(doc, { clipboard: { writeText: async text => writes.push(text) } });
  assert.equal(get('device-check').disabled, false);
  get('device-check').click();
  assert.equal(get('check-list').children.length, 4);
  assert.equal(get('device-success').hidden, false);
  assert.equal(writes.length, 0);
  await get('send-result').click();
  assert.match(writes.pop(), /All 4/);
  get('share-help').scrollWidth = 200;
  get('device-check').click();
  assert.equal(get('report-help').hidden, false);
  await get('send-result').click();
  assert.match(writes.pop(), /failed.*narrow/);
  await get('share-help').click();
  assert.doesNotMatch(writes.pop(), /failed|narrow/);
  get('share-help').scrollWidth = 100;
  get('device-check').click();
  assert.equal(get('report-help').hidden, true);
  await get('first-task').click({ target: { closest: () => ({ dataset: { preview: 'p/x' } }) } });
  assert.equal(writes.pop(), assistantNote('p/x'));
});

test('the board recommends starters without replacing a specific choice', () => {
  const tasks = ['p/two', 'p/one'].map(ref => ({ ref, size: 'S', state: 'o', starterHours: ref === 'p/one' ? 24 : undefined }));
  const pages = [{ id: 'p', tasks }];
  assert.match(firstCard(pages), /data-preview="p\/one"/);
  assert.match(firstCard(pages, '?task=p/two'), /data-preview="p\/two"/);
});
