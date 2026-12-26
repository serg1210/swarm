import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sortProjects, trailerFrames, trailerView, projectCard, projectLayers, projectLink, tabs, taskRequest, projectProposal, suggestionLink, mapColumns } from '../site/project-list.mjs';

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

test('the sort follows the chosen column and direction', () => {
  const rich = { ...finished, spend: { week: 4 } };
  assert.deepEqual(sortProjects([p, rich], 'quota'), [rich, p]);
  assert.deepEqual(sortProjects([p, rich], 'progress'), [rich, p]);
  assert.deepEqual(sortProjects([p, rich], 'progress', 'ascending'), [p, rich]);
  assert.deepEqual(sortProjects([p, rich], 'name', 'ascending'), [rich, p]);
  assert.deepEqual(sortProjects([rich, p], 'constructor'), [p, rich], 'an unknown column sorts by open tasks');
});

test('a row shows the task map, every count as a link to those tasks, the next version, one action and a cue', () => {
  const row = projectCard({ ...p, spend: { week: 4 } });
  assert.match(row, /^<tr class="prow" data-pid="core">/);
  assert.match(row, /<a class="pname" id="row-core" href="\?projectKey=serg1210%2Fswarm%23core" data-pid="core">Swarm core<svg class="chev"/);
  // The map leads with the version a contribution moves forward. Without one it shows every task.
  assert.equal(row.match(/class="sq /g).length, p.current.tasks.length);
  const all = projectCard({ ...p, current: null });
  assert.equal(all.match(/class="sq /g).length, tasks.length);
  assert.match(all, /1 of 5 done/);
  assert.ok(row.includes('>1 open<'), 'the counts match the squares');
  assert.ok(all.includes('aria-label="2 open in Swarm core">2 open<'));
  assert.match(all, /&amp;state=in-progress"[^>]+data-show="w"\s+aria-label="1 in progress in Swarm core"/);
  assert.match(all, /&amp;state=in-review"[^>]+data-show="r"\s+aria-label="1 in review in Swarm core"/);
  assert.match(row, /\$4\.00/);
  assert.doesNotMatch(projectCard({ ...p, spend: { week: 0 } }), /of quota/);
  assert.match(row, /data-action="suggest" data-pid="core">Suggest a task</, 'nothing to start yet');
  assert.match(projectCard({ ...p, current: null, sessions: [{}, {}] }), /1 in progress</, 'only work with a square is counted');
  assert.match(projectCard(finished), /All 1 done/);
  assert.match(projectCard({ ...p, available: false }), /1 of 5 done<\/span><span>Data unavailable/);
  const empty = projectCard({ ...finished, tasks: [], merged: 0 });
  assert.match(empty, /No tasks yet/);
  assert.doesNotMatch(empty, /class="map|NaN/);
  assert.equal(projectLink({ key: 'org/lib#lib' }), '?projectKey=org%2Flib%23lib');
});

test('Contribute names its project, agent and task, and marks that task in the map', () => {
  const options = { ref: 'core/t4', runner: 'codex' };
  const row = projectCard(p, options);
  assert.match(row, /data-contribute="core\/t4" data-pid="core"\s+aria-label="Contribute to Swarm core with Codex: Task 4"><svg class="logo"[^>]+><use href="#logo-codex"\/><\/svg>Contribute</);
  assert.match(row, /class="sq o pick" data-ref="core\/t4"/);
  assert.doesNotMatch(row, /primary|Next task/);
  assert.match(projectCard(p, { ...options, primary: true }), /class="btn go primary" id="pick-task"/);
  // One click starts it on a connected computer, so the row names the task first.
  assert.match(projectCard(p, { ...options, connected: true }), /Next task: Task 4</);
  assert.doesNotMatch(projectCard({ ...p, available: false }, options), /data-contribute|Suggest a task/);
});

test('a started task shows its step, the agent’s own update, an invitation and the next task once it is submitted', () => {
  const page = (state, options = {}) => projectLayers(p, { picked: 'core/t4', result: { state }, again: 'core/t3', ...options });
  const current = html => /aria-current="step"><i[^>]*><\/i>([^<]+)</.exec(html)?.[1];
  assert.deepEqual(['waiting', 'running', 'submitted', 'merged', 'verified'].map(s => current(page(s))),
    ['Sent', 'Claimed', 'Pull request', 'Merged', 'Merged']);
  const live = [{ repo: 'serg1210/swarm', ref: 'core/t4', status: 'Running <check>', step: 3, total: 5 }];
  assert.match(page('running', { live }), /Running &lt;check&gt;, step 3 of 5</);
  assert.match(page('waiting'), /data-copy="invite-link">Copy invitation link</);
  assert.doesNotMatch(page('running'), /Contribute again/);
  assert.match(page('submitted'), /data-contribute="core\/t3" data-pid="core">.*Contribute again</);
  assert.doesNotMatch(page('merged', { again: null }), /Contribute again/);
});

test('a person with several computers is one contributor', () => {
  const html = projectLayers({ ...p, stats: { workers: [{ handle: 'ana', tasks: 2, costUsd: 1 }, { handle: 'dani', tasks: 4, costUsd: 0 }, { handle: 'Ana', tasks: 3, costUsd: 0.5 }] } }, { active: 'Contributors' });
  assert.match(html, />ana<[\s\S]*5 tasks merged, \$1\.50 of quota<[\s\S]*>dani<[\s\S]*4 tasks merged</);
  assert.doesNotMatch(html, />Ana<|\$0\.00/);
});

test('a phone hands the task to a computer and keeps the command', () => {
  const html = projectLayers(p, { phone: true });
  assert.match(html, /class="btn primary phone" data-copy="desktop-link">Copy link for your computer</);
  assert.equal(html.match(/btn primary/g).length, 1);
  assert.ok(html.indexOf('id="cmd"') > html.indexOf('Other ways to start'));
});

test('the map keeps catalog order, groups by status on request, and marks the next version and a highlighted task', () => {
  const marks = html => Array.from(html.matchAll(/class="sq (\w)/g), x => x[1]).join('');
  assert.equal(marks(projectCard({ ...p, current: null })), 'mrwoo');
  const mixed = { ...p, tasks: [tasks[3], tasks[2], tasks[0], tasks[1]] };
  assert.equal(marks(projectLayers(mixed, {})), 'owmr');
  assert.equal(marks(projectLayers(mixed, { grouped: true })), 'mrwo');
  assert.match(projectLayers(p, {}), /class="sq o v" data-ref="core\/t4"[^>]+aria-label="Task 4, Open, next version"/);
  const pinned = projectLayers(p, { state: 'r', pin: 'core/t1' });
  assert.match(pinned, /class="sq r pin" data-ref="core\/t1"/);
  assert.match(pinned, /data-pin="core\/t1"[^>]+\s+aria-pressed="true"/);
  assert.match(pinned, /data-action="clear"/);
  assert.doesNotMatch(projectLayers(p, { pin: 'core/t3' }), / pin"|data-action="clear"/, 'an open task is chosen, never highlighted');
});

test('the project page shows one mark per task in catalog order, distinct ids and one selected tab', () => {
  const mixed = { ...p, tasks: [tasks[3], tasks[2], tasks[0], tasks[4], tasks[1]] };
  const before = mixed.tasks.map(t => t.ref);
  const html = projectLayers(mixed, {});
  assert.deepEqual(Array.from(html.matchAll(/class="sq (\w)(?: v)?" data-ref="([^"]+)"/g), x => x[1] + ' ' + x[2]),
    ['o core/t3', 'w core/t2', 'm core/t0', 'o core/t4', 'r core/t1']);
  assert.deepEqual(mixed.tasks.map(t => t.ref), before);
  assert.match(html, /<div class="count"><span>1 of 5 tasks done<\/span>/);
  assert.doesNotMatch(html, /\d%</);
  const ids = [...(projectCard(p) + html).matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
  assert.equal(ids.length, new Set(ids).size);
  for (const tab of tabs) {
    const doc = projectLayers(p, { active: tab });
    assert.ok(doc.includes('id="tab-' + tab + '" role="tab" aria-selected="true"'));
    assert.equal(doc.match(/aria-selected="true"/g).length, 1);
  }
  assert.ok(projectLayers(p, { active: 'Unknown' }).includes('id="tab-Tasks" role="tab" aria-selected="true"'));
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
  assert.match(projectLayers(p, { paired: true }), /id="work" aria-label="Contribute to Swarm core with Claude Code: Task 4"><svg class="logo"[^>]+><use href="#logo-claude"\/><\/svg>Contribute</);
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
  assert.match(html, /is working on Swarm core<span class="sub">direct session</, 'an agent without a task is listed too');
  assert.doesNotMatch(html, /closed signal|other repository|javascript:|<img|<script/);
  assert.doesNotMatch(projectLayers(p, { state: 'w' }), /class="sub"/);
});

test('the exact task never silently falls back to another open task', () => {
  assert.equal(taskRequest('core', 'core/t3'), 'Do only Swarm task core/t3 for serg1210/swarm#core. If it is unavailable, stop.');
  assert.equal(taskRequest('core'), 'Do one Swarm task for serg1210/swarm#core.');
  for (const ref of ['core/t1', 'end/t', 'core/evil;echo', 'core/missing']) {
    assert.equal(taskRequest('core', 'core/evil;echo'), null);
    const html = projectLayers(p, { picked: ref });
    assert.match(html, ref === 'core/t1' ? /This task is no longer open\. A pull request for it is open\./ : /Your task is no longer open\./);
    assert.match(html, /id="reset-pick">Use any open task</);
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
  for (const name of ['tab', 'state', 'runner', 'view', 'sort', 'dir', 'order']) assert.ok(page.includes(`q.set('${name}'`), name);
  assert.doesNotMatch(page, /id="dock"|sample-toggle|only-sample|S\.selected = m\.projects\[0\]/);
  assert.match(page, /prefers-reduced-motion/);
});

test('a quiet claim stays in progress and is never offered as a task to start', () => {
  const quiet = { ...p, tasks: [{ ...tasks[2], state: 'q' }], open: 0, review: 0, merged: 0, working: 0 };
  const row = projectCard(quiet);
  assert.match(row, /class="sq q" data-ref="core\/t2"[^>]+aria-label="Task 2, In progress, no recent update"/);
  assert.doesNotMatch(row, /All 1 done/);
  const html = projectLayers(quiet, { live: [{ ref: 'core/t2', status: 'Old update' }] });
  assert.match(html, /<h2 class="task-title">No open tasks<\/h2>/);
  assert.match(html, /Task 2<span class="sub">No recent update<\/span>/);
  assert.doesNotMatch(html, /Old update|data-task=|id="work"|id="cmd"/);
});

test('an unconfirmed task cannot appear as open, done or startable in the list or on the project page', () => {
  const stale = { ...p, tasks: [{ ...tasks[3], state: 'u' }], open: 0, merged: 0, review: 0, working: 0,
    availabilityKnown: false, reviewsUnknown: true, offline: true };
  const row = projectCard(stale);
  assert.match(row, /1 task</);
  assert.doesNotMatch(row, /All \d+ done|data-show=|class="counts"|Suggest a task/);
  // Contribute stays available and names no task: the project page offers the connect command.
  assert.match(row, /data-contribute="" data-pid="core"/);
  assert.equal(projectCard({ ...stale, offline: false }).match(/title="Not confirmed"/g).length, 2, 'an unknown count is marked beside a known one');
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
  assert.match(start(), /No open tasks<\/h2>[\s\S]*<a href="https:\/\/github.com\/org\/away\/pull\/14">Read pull request #14<\/a>/);
  assert.doesNotMatch(start(), /example\.org|pull\/5|pull\/15|id="work"/);
  const empty = projectLayers({ ...project, tasks: [] }, {});
  assert.match(empty, /<p class="links"><button type="button" class="link" data-action="suggest" data-pid="core">Suggest a task</);
  assert.doesNotMatch(empty, /role="tablist"|class="progress"|id="start-task"/);
  assert.doesNotMatch(start({ availabilityKnown: false }), /Read pull request/);
  assert.doesNotMatch(start({ available: false }), /Read pull request|id="cmd"/);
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

test('a large map shows every task, counts every state, and never shows a rounded percentage', () => {
  const list = Array.from({ length: 1200 }, (_, i) => ({ ref: 'core/a' + i, title: 'Task ' + i, state: 'mrwqou'[i % 6] }));
  const dense = { ...p, tasks: list, merged: 200 };
  for (const html of [projectCard(dense), projectLayers(dense, {})]) {
    const counts = {};
    for (const [, key] of html.matchAll(/<i class="sq (\w)\b/g)) counts[key] = (counts[key] || 0) + 1;
    assert.deepEqual(counts, { m: 200, r: 200, w: 200, q: 200, o: 200, u: 200 });
    assert.doesNotMatch(html, /\d%</);
  }
  assert.equal(projectLayers(dense, {}).match(/class="scrub"/g).length, 1);
  assert.match(projectLayers(dense, {}), /max="1199"/);
  assert.equal(projectCard(dense).match(/class="scrub"/g).length, 1);
  const almost = list.map((t, i) => ({ ...t, state: i ? 'm' : 'o' }));
  assert.match(projectLayers({ ...dense, tasks: almost, merged: 1199 }, {}), /1199 of 1200 tasks done/);
});

test('a map switches to one keyboard target before its squares shrink below 24px on a 320px screen', () => {
  const list = Array.from({ length: 12 }, (_, i) => ({ ref: 'core/item-' + i, title: 'Item ' + i, state: 'o' }));
  const marks = projectLayers({ ...p, tasks: list.slice(0, 11), merged: 0 }, {});
  assert.equal(marks.match(/class="sq o"/g).length, 11);
  assert.doesNotMatch(marks, /class="scrub"/);
  // Eleven tasks take six columns of at most 28px, including a 2px gap.
  assert.equal(mapColumns(11), 6);
  assert.match(page, /\.map \{[^}]+gap: 2px; max-width: calc\(var\(--cols\) \* 28px\)/);
  const strip = projectLayers({ ...p, tasks: list, merged: 0 }, {});
  assert.match(strip, /class="scrub"[^>]+max="11"/);
  assert.equal(strip.match(/<i class="sq o"/g).length, 12);
  assert.doesNotMatch(strip, /<button[^>]+class="sq /);
});

test('a listed project whose open tasks are not read yet still offers the connect command', () => {
  const unread = { ...p, key: 'org/lib#lib', repo: 'org/lib', id: 'lib', name: 'lib', open: 0, merged: 0, working: 0, review: 0,
    availabilityKnown: false, tasks: [{ ref: 'lib/a', title: 'A', state: 'u' }] };
  const html = projectLayers(unread, { checked: true });
  assert.match(html, /<h2 class="task-title">Connect your computer<\/h2>/);
  assert.match(html, /id="cmd">npx github:serg1210\/swarm connect --runner claude</);
  assert.equal(html.match(/class="btn primary"/g).length, 1);
  // Connecting needs no task, so it does not wait for the first check. A phone gets the link instead.
  assert.match(projectLayers(unread, {}), /id="cmd"/);
  assert.match(projectLayers(unread, { phone: true }), /Copy link for your computer[\s\S]*id="desktop-link">https:\/\/serg1210\.github\.io\/swarm\/\?projectKey=org%2Flib%23lib</);
  assert.doesNotMatch(projectLayers({ ...unread }, { phone: true }), /id="cmd"/);
  assert.doesNotMatch(projectLayers({ ...unread, available: false }, { checked: true }), /id="cmd"/);
});

test('the overview shows the vision, next version, pace, quota and trailer', () => {
  const html = projectLayers({ ...p, spend: { day: 1.5, week: 4 } }, { active: 'Overview' });
  assert.match(html, /<dt>Vision<\/dt><dd>Help build things<\/dd>/);
  // The next version stands beside the task map, once.
  assert.equal(html.match(/Next release/g).length, 1);
  assert.match(html, /Quota used: \$1\.50 today, \$4\.00 this week/);
  assert.match(html, /data-action="trailer"[^>]*>Watch trailer</);
  const frames = trailerFrames(p);
  assert.equal(frames.length, 4);
  assert.deepEqual(frames[0], ['The idea', 'Help build things']);
  assert.match(trailerView({ ...p, name: '<img>' }), /&lt;img&gt; trailer[\s\S]*id="previous"[\s\S]*id="play"[\s\S]*id="next-slide"/);
});

test('a chosen task offers the agent request, a preview command and a link next to the connect command', () => {
  const html = projectLayers(p, { picked: 'core/t3' });
  assert.match(html, /data-copy="preview-request">Copy request for your agent</);
  assert.match(html, /id="c-first">npx github:serg1210\/swarm first --repo serg1210\/swarm --task core\/t3</);
  assert.match(html, /<code>core\/t3<\/code>/);
});
