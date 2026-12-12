import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { firstCard } from '../../../../site/first.mjs';

const task = (ref, size, state = 'o') => ({ ref, state, size, title: 'Fix ' + ref });
const projects = [
  { id: 'core', name: 'Swarm core', tasks: [
    task('core/big', 'L'), task('core/mid', 'M'), task('core/busy', 'S', 'w'),
    task('core/review', 'S', 'r'), task('core/closed', 'S', 'm'), task('core/trim', 'S'),
  ] },
  { id: 'docs', name: 'Docs <b>team</b>', tasks: [{ ...task('docs/start', 'S'), outcome: 'Read <img> safely' }] },
];
const command = ref => 'npx github:serg1210/swarm first --repo serg1210/swarm --task ' + ref;

test('the page renders a preview before the feed and install controls', () => {
  const html = readFileSync(new URL('../../../../site/index.html', import.meta.url), 'utf8');
  const place = html.indexOf('id="first-task"');
  assert.ok(place >= 0 && place < html.indexOf('id="stream"') && place < html.indexOf('id="start"'));
  assert.match(html, /from ['"]\.\/first\.mjs['"]/);
  assert.match(html, /firstCard\s*\(/);
  assert.match(html, /location\.search/);
});

test('smallest first across projects, stable ties, escaped value and exact copy action', () => {
  const before = structuredClone(projects);
  assert.ok(firstCard(projects, '', 0).includes(command('core/trim')));
  const html = firstCard(projects, '', 0.999);
  assert.equal(firstCard(projects, '', 0.999), html);
  assert.deepEqual(projects, before);
  assert.match(html, /Docs &lt;b&gt;team&lt;\/b&gt;/);
  assert.match(html, /Read &lt;img&gt; safely/);
  assert.doesNotMatch(html, /<img|--start|claude-cli:|swarm run/);
  assert.match(html, /href=["']\?task=docs(?:\/|%2[fF])start["']/);
  const id = html.match(/<button\b[^>]*data-copy=["']([^"']+)["']/)?.[1];
  assert.ok(id);
  assert.ok(html.includes('id="' + id + '"') || html.includes("id='" + id + "'"));
  assert.ok(html.includes('>' + command('docs/start') + '<'));
  assert.match(html, /preview/i);
  assert.match(html, /quota/i);
  assert.ok(firstCard([{ ...projects[0], tasks: projects[0].tasks.slice(0, 2) }]).includes(command('core/mid')));
});

test('an explicit link chooses only that task, even after a live refresh', () => {
  const query = '?task=core%2Fbig&repo=other/repo&start=now';
  const html = firstCard(projects, query);
  assert.ok(html.includes(command('core/big')));
  assert.match(html, /Fix core\/big/);
  assert.doesNotMatch(html, /other\/repo|--start|core\/trim/);
  const refreshed = structuredClone(projects);
  refreshed[0].tasks[0].state = 'w';
  const unavailable = [
    firstCard(refreshed, query), firstCard([]),
    ...['', 'core/busy', 'core/review', 'core/closed', 'core/missing', 'core/trim&task=core/big',
      'core/trim%20--start%20now', '%3Cimg%3E'].map(value => firstCard(projects, '?task=' + value)),
    firstCard([{ id: 'core', tasks: [task('docs/start', 'S'), task('core/x;echo', 'S')] }]),
  ];
  for (const message of unavailable) {
    assert.doesNotMatch(message, /npx |data-copy|--start|<img|claude-cli:/);
    assert.match(message, /<a\b[^>]*href=/);
    assert.ok(message.replace(/<[^>]*>/g, '').trim());
  }
});
