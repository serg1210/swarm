import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sortProjects, projectCard, projectLayers, projectLink, tabs, taskRequest, projectProposal, suggestionLink } from '../site/project-list.mjs';

const tasks = ['m','r','w','o','o'].map((state, i) => ({ ref: 'core/t' + i, title: 'Task ' + i, state }));
const p = {
  id: 'core', name: 'Swarm core', vision: 'Help build things', tasks, merged: 1, working: 1, review: 1, open: 2,
  current: { id: 'v2', tasks: [tasks[4]], benefit: 'Next release' },
};
const finished = { ...p, id: 'end', name: 'Finished', open: 0, merged: 1, working: 0, review: 0,
  tasks: [{ ...tasks[0], ref: 'end/t' }], current: null };
const page = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');

test('projects with open tasks come first, then by name, and the original order is left alone', () => {
  const quiet = { ...finished, id: 'aaa', name: 'Aardvark' };
  const list = [finished, quiet, p];
  assert.deepEqual(sortProjects(list), [p, quiet, finished]);
  assert.deepEqual(list, [finished, quiet, p]);
});

test('the whole row is one link to the project, with a strip, one status and a cue', () => {
  const row = projectCard(p);
  assert.match(row, /^<a class="row" data-pid="core" id="row-core" href="\?projectKey=serg1210%2Fswarm%23core">/);
  assert.equal(row.match(/<a /g).length, 1);
  assert.doesNotMatch(row, /<button/);
  assert.match(row, /role="img" aria-label="1 of 5 tasks done"/);
  assert.equal(row.match(/class="bin"/g).length, tasks.length);
  assert.match(row, /<span class="status act">2 open tasks<\/span><svg class="chev"/);
  for (const [extra, text] of [[{ open: 1 }, '1 open task'], [{ open: 0 }, '1 in progress'], [{ open: 0, working: 0 }, '1 in review'],
    [{ open: 0, working: 0, sessions: [{}, {}] }, '2 in progress'], [{ available: false }, 'Data unavailable']]) {
    assert.ok(projectCard({ ...p, ...extra }).includes('>' + text + '</span>'), text);
  }
  assert.match(projectCard(finished), /<span class="status">All tasks done</);
  const empty = projectCard({ ...finished, tasks: [], merged: 0 });
  assert.match(empty, /class="row bare"/);
  assert.match(empty, />No tasks yet</);
  assert.doesNotMatch(empty, /class="strip"|NaN/);
  assert.equal(projectLink({ key: 'org/lib#lib' }), '?projectKey=org%2Flib%23lib');
});

test('the project page shows one mark per task in catalog order, distinct ids and one selected tab', () => {
  const mixed = { ...p, tasks: [tasks[3], tasks[2], tasks[0], tasks[4], tasks[1]] };
  const before = mixed.tasks.map(t => t.ref);
  const html = projectLayers(mixed, {});
  assert.deepEqual(Array.from(html.matchAll(/class="sq (\w)" data-ref="([^"]+)"/g), x => x[1] + ' ' + x[2]),
    ['o core/t3', 'w core/t2', 'm core/t0', 'o core/t4', 'r core/t1']);
  assert.deepEqual(mixed.tasks.map(t => t.ref), before);
  assert.match(html, /<p class="count">1 of 5 tasks done<\/p>/);
  assert.doesNotMatch(html, /\d%/);
  const ids = [...(projectCard(p) + html).matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
  assert.equal(ids.length, new Set(ids).size);
  for (const tab of tabs) {
    const doc = projectLayers(p, { active: tab });
    assert.ok(doc.includes('id="tab-' + tab + '" role="tab" aria-selected="true"'));
    assert.equal(doc.match(/aria-selected="true"/g).length, 1);
  }
  assert.ok(projectLayers(p, { active: 'Overview' }).includes('id="tab-Tasks" role="tab" aria-selected="true"'));
});

test('a project page has one filled button and leads with the next open task', () => {
  for (const options of [{}, { paired: true }, { runner: 'codex' }, { active: 'Versions' }, { picked: 'core/t4' }]) {
    const html = projectLayers(p, options);
    assert.equal(html.match(/class="btn primary"/g).length, 1, JSON.stringify(options));
    assert.ok(html.indexOf('id="start-task"') < html.indexOf('class="progress"'));
    assert.ok(html.indexOf('class="progress"') < html.indexOf('role="tablist"'));
  }
  // The next task comes from the current version. A picked task replaces it.
  assert.match(projectLayers(p, {}), /<h2 class="task-title">Task 4<\/h2>/);
  assert.match(projectLayers(p, { picked: 'core/t3' }), /<h2 class="task-title">Task 3<\/h2>/);
  assert.match(projectLayers(p, {}), /id="cmd">npx github:serg1210\/swarm connect --runner claude</);
  assert.match(projectLayers(p, { runner: 'codex' }), /connect --runner codex</);
  assert.match(projectLayers(p, { paired: true }), /id="work" aria-label="Agree and start this task: Task 4">Agree and start this task</);
});

test('task lists show one state at a time, capped at eight with a Show more control', () => {
  const many = { ...p, open: 11, tasks: [...tasks, ...Array.from({ length: 9 }, (_, i) => ({ ref: 'core/x' + i, title: 'Extra ' + i, state: 'o' }))] };
  const rows = html => html.match(/class="task"/g).length;
  const open = projectLayers(many, {});
  assert.equal(rows(open), 8);
  assert.match(open, /id="show-more" type="button" aria-expanded="false">Show 3 more</);
  const all = projectLayers(many, { expanded: true });
  assert.equal(rows(all), 11);
  assert.match(all, /aria-expanded="true">Show fewer</);
  assert.deepEqual(Array.from(open.matchAll(/data-state="(\w)" aria-pressed="(\w+)"/g), x => x[1] + x[2]), ['otrue', 'wfalse', 'rfalse', 'mfalse']);
  const review = projectLayers(many, { state: 'r' });
  assert.equal(rows(review), 1);
  assert.doesNotMatch(review, /id="show-more"/);
  // A state with no tasks falls back to the first one that has some. One state needs no filter.
  assert.match(projectLayers(many, { state: 'u' }), /data-state="o" aria-pressed="true"/);
  assert.doesNotMatch(projectLayers(finished, {}), /data-state=/);
  assert.match(projectLayers(many, {}), /<button type="button" class="task" data-task="core\/t3">/);
});

test('only this project’s in-progress tasks show an agent’s status, with untrusted text escaped', () => {
  const update = { who: '<script>', ref: 'core/t2', status: '<img src=x>', url: 'javascript:x', at: '2026-12-12T19:00:00Z' };
  const html = projectLayers(p, { state: 'w', live: [update, { ...update, ref: 'core/t1', status: 'closed signal' },
    { ...update, repo: 'org/other', status: 'other repository' }, { ...update, direct: true, project: 'core', status: 'direct session' }] });
  assert.match(html, /Task 2<span class="sub">&lt;img src=x&gt;<\/span>/);
  assert.doesNotMatch(html, /closed signal|other repository|direct session|javascript:|<img|<script/);
  assert.doesNotMatch(projectLayers(p, { state: 'w' }), /class="sub"/);
});

test('the exact task never silently falls back to another open task', () => {
  assert.equal(taskRequest('core', 'core/t3'), 'Do only Swarm task core/t3 for serg1210/swarm#core. If it is unavailable, stop.');
  assert.equal(taskRequest('core'), 'Do one Swarm task for serg1210/swarm#core.');
  for (const ref of ['core/t1', 'end/t', 'core/evil;echo', 'core/missing']) {
    assert.equal(taskRequest('core', 'core/evil;echo'), null);
    const html = projectLayers(p, { picked: ref });
    assert.match(html, /This task is no longer open\./);
    assert.match(html, /id="reset-pick">Choose another open task</);
    assert.doesNotMatch(html, /id="cmd"|id="work"|Task 4<\/h2>/);
  }
});

test('project links and one-sentence ideas create reviewable GitHub drafts with no submission', () => {
  for (const invalid of [null, 'http://evil.com/x/y', 'https://github.com/a/b/issues', 'a/b?n=x', 'a/..', 'a/b#foo']) {
    assert.equal(projectProposal(invalid), null);
  }
  for (const input of ['owner/repo', 'github.com/owner/repo', 'https://github.com/owner/repo/']) {
    const proposal = projectProposal(input);
    assert.equal(proposal.url, 'https://github.com/owner/repo');
    assert.match(proposal.share, /\?project=owner%2Frepo/);
    assert.match(proposal.draft, /^https:\/\/github.com\/serg1210\/swarm\/issues\/new\?/);
  }
  assert.equal(suggestionLink(p, ' ', 'why'), null);
  assert.equal(suggestionLink(p, 'x'.repeat(141), ''), null);
  const url = new URL(suggestionLink(p, 'Fix links &labels=x', 'Easier to share'));
  assert.equal(url.searchParams.get('title'), '[core] Fix links &labels=x');
  assert.match(url.searchParams.get('body'), /Easier to share/);
  assert.ok(!url.searchParams.has('labels'));
});

test('the page opens on the project list, one view at a time, with views and filters in the address', () => {
  assert.ok(page.indexOf('id="view-projects"') < page.indexOf('id="view-project"'));
  for (const view of ['projects', 'project', 'activity', 'setup', 'add', 'check']) {
    assert.ok(page.includes(`html[data-view="${view}"]`), view);
  }
  assert.match(page, /view === 'setup' \|\| hash === '#start' \|\| hash === '#requirements' \? 'setup' : 'projects'/);
  assert.match(page, /if \(S\.tab !== 'Tasks'\) q\.set\('tab', S\.tab\.toLowerCase\(\)\);\s+else if \(S\.state !== 'o'\) q\.set\('state', stateSlugs\[S\.state\]\);/);
  assert.doesNotMatch(page, /id="dock"|data-sort=|sample-toggle|only-sample|S\.selected = m\.projects\[0\]/);
  assert.match(page, /prefers-reduced-motion/);
});

test('a quiet claim stays in progress and is never offered as a task to start', () => {
  const quiet = { ...p, tasks: [{ ...tasks[2], state: 'q' }], open: 0, review: 0, merged: 0, working: 0 };
  const row = projectCard(quiet);
  assert.match(row, /class="slice w"/);
  assert.match(row, /<span class="status">In progress</);
  assert.doesNotMatch(row, /All tasks done/);
  const html = projectLayers(quiet, { live: [{ ref: 'core/t2', status: 'Old update' }] });
  assert.match(html, /No open tasks\./);
  assert.match(html, /class="sq w" data-ref="core\/t2"/);
  assert.doesNotMatch(html, /Old update|data-task=|id="work"|id="cmd"/);
});

test('an unconfirmed task cannot appear as open, done or startable in the list or on the project page', () => {
  const stale = { ...p, tasks: [{ ...tasks[3], state: 'u' }], open: 0, merged: 0, review: 0, working: 0,
    availabilityKnown: false, reviewsUnknown: true, offline: true };
  const row = projectCard(stale);
  assert.match(row, /<span class="status">Checking tasks</);
  assert.doesNotMatch(row, /All tasks done|open task/);
  for (const active of tabs) {
    const html = projectLayers(stale, { active, picked: stale.tasks[0].ref, checked: true });
    assert.doesNotMatch(html, /id="work"|id="cmd"|data-task=/);
    assert.match(html, /Checking which tasks are open/);
  }
});

test('the deployed page waits for live data and keeps a paired start to its own task', () => {
  assert.match(page, /live: S.live, prsFresh: S.prs/);
  // A paired start may use the snapshot for its own task only; the local start checks the board.
  assert.match(page, /pairMatches\(selected, S\.pickedRef\) \? openPaired\(selected, S\.pickedRef\) : selected/);
  assert.match(page, /p === project \? openPaired\(p, S.pickedRef\) : p/);
  assert.match(page, /kind: 'opened'/);
  assert.match(page, /checked: S\.checked/);
  assert.doesNotMatch(page, /function fixtures\(|core\/demo-stream|sample-0/);
});

test('a project with no open tasks points to a real pull request in that repository', () => {
  const row = (n, extra = {}) => ({ ref: 'core/a', title: 'Fix', state: 'r', pr: { n, ...extra } });
  const project = { ...p, repo: 'org/away', open: 0, tasks: [row(5, { draft: true }), row(-1),
    row('not-a-number'), row(14, { url: 'https://example.org/' }), row(15)] };
  const start = (extra = {}, picked = null) => {
    const html = projectLayers({ ...project, ...extra }, { picked });
    return html.slice(html.indexOf('id="start-task"'), html.indexOf('class="progress"'));
  };
  assert.match(start(), /No open tasks\. <a href="https:\/\/github.com\/org\/away\/pull\/14">Read pull request #14<\/a>/);
  assert.doesNotMatch(start(), /example\.org|pull\/5|pull\/15|id="work"/);
  const empty = projectLayers({ ...project, tasks: [] }, {});
  assert.match(empty, /No tasks yet\.<\/p><p class="links"><button type="button" class="link" data-action="suggest" data-pid="core">Suggest a task</);
  assert.doesNotMatch(empty, /role="tablist"|class="progress"|id="start-task"/);
  assert.doesNotMatch(start({ availabilityKnown: false }), /Read pull request/);
  assert.doesNotMatch(projectLayers({ ...project, available: false }, {}), /Read pull request|role="tablist"/);
  assert.doesNotMatch(start({}, 'core/gone'), /Read pull request|connect --runner/);
});

test('copying a link to a task keeps the Codex selection and never shares a pairing secret', () => {
  const html = projectLayers({ ...p, repo: 'org/away' }, { runner: 'codex', paired: true });
  const url = new URL(html.match(/id="desktop-link">([^<]+)/)[1].replaceAll('&amp;', '&'));
  assert.equal(url.searchParams.get('runner'), 'codex');
  assert.equal(url.searchParams.get('task'), 'core/t4');
  assert.equal(url.searchParams.get('projectKey'), 'org/away#core');
  assert.equal(url.hash, '');
});

test('large strips use bounded columns, count every state, and never show a rounded percentage', () => {
  const list = Array.from({ length: 1200 }, (_, i) => ({ ref: 'core/a' + i, title: 'Task ' + i, state: 'mrwqou'[i % 6] }));
  const dense = { ...p, tasks: list, merged: 200 };
  for (const html of [projectCard(dense), projectLayers(dense, {})]) {
    assert.equal(html.match(/class="bin/g).length, 144);
    const counts = {};
    for (const [, key, n] of html.matchAll(/class="slice (\w)" style="flex:(\d+)"/g)) counts[key] = (counts[key] || 0) + Number(n);
    assert.deepEqual(counts, { m: 200, r: 200, w: 400, o: 200, u: 200 });
    assert.doesNotMatch(html, /\d%</);
  }
  assert.equal(projectLayers(dense, {}).match(/class="scrub"/g).length, 1);
  assert.match(projectLayers(dense, {}), /max="1199"/);
  assert.doesNotMatch(projectCard(dense), /class="scrub"|<input/);
  const almost = list.map((t, i) => ({ ...t, state: i ? 'm' : 'o' }));
  assert.match(projectLayers({ ...dense, tasks: almost, merged: 1199 }, {}), /1199 of 1200 tasks done/);
});

test('strips switch to one keyboard target before marks shrink below 24px on a 320px screen', () => {
  const list = Array.from({ length: 12 }, (_, i) => ({ ref: 'core/item-' + i, title: 'Item ' + i, state: 'o' }));
  const marks = projectLayers({ ...p, tasks: list.slice(0, 11), merged: 0 }, {});
  assert.equal(marks.match(/class="sq o"/g).length, 11);
  assert.doesNotMatch(marks, /class="scrub"/);
  // 288px of content holds eleven 24px marks with 2px gaps.
  assert.ok((288 - 10 * 2) / 11 >= 24 && (288 - 11 * 2) / 12 < 24);
  assert.match(page, /\.bar-sq \{ position: relative; display: flex; gap: 2px;/);
  const strip = projectLayers({ ...p, tasks: list, merged: 0 }, {});
  assert.match(strip, /class="scrub"[^>]+max="11"/);
  assert.equal(strip.match(/class="slice o"/g).length, 12);
  assert.doesNotMatch(strip, /class="sq /);
});

test('a listed project whose open tasks are not read yet still offers the connect command', () => {
  const unread = { ...p, key: 'org/lib#lib', repo: 'org/lib', id: 'lib', name: 'lib', open: 0, merged: 0, working: 0, review: 0,
    availabilityKnown: false, tasks: [{ ref: 'lib/a', title: 'A', state: 'u' }] };
  const html = projectLayers(unread, { checked: true });
  assert.match(html, /<h2 class="task-title">Connect your computer<\/h2>/);
  assert.match(html, /id="cmd">npx github:serg1210\/swarm connect --runner claude</);
  assert.equal(html.match(/class="btn primary"/g).length, 1);
  // Before the first check, and when the feed is unavailable, nothing is offered.
  assert.doesNotMatch(projectLayers(unread, {}), /id="cmd"/);
  assert.doesNotMatch(projectLayers({ ...unread, available: false }, { checked: true }), /id="cmd"/);
});
