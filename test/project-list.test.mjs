import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sortProjects, projectCard, projectLayers, tabs, taskRequest, projectProposal, suggestionLink,
  visionView, trailerView, trailerFrames } from '../site/project-list.mjs';

const tasks = ['m','r','w','o','o'].map((state, i) => ({ ref: 'core/t' + i, title: 'Task ' + i, state }));
const p = {
  id: 'core', name: 'Swarm core', vision: 'Help build things', tasks, merged: 1, working: 1, review: 1, open: 2,
  current: { id: 'v2', tasks: [tasks[4]], benefit: 'Next release' }, spend: { day: 1, week: 3.5 },
};
const finished = { ...p, id: 'end', name: 'Finished', open: 0, merged: 1, working: 0, review: 0,
  tasks: [{ ...tasks[0], ref: 'end/t' }], current: null, spend: { day: 0, week: 9 } };

test('every sortable column supports both directions, leaves the original order alone and counts direct sessions', () => {
  const list = [finished, p];
  assert.deepEqual(sortProjects(list), [p, finished]);
  for (const key of ['open', 'review', 'working', 'quota', 'progress']) {
    const expected = ['quota','progress'].includes(key) ? list : [p, finished];
    assert.deepEqual(sortProjects(list, key), expected);
    assert.deepEqual(sortProjects(list, key, 'ascending'), [...expected].reverse());
  }
  const busy = { ...finished, sessions: [{},{}] };
  assert.equal(sortProjects([p, busy], 'working')[0], busy);
  assert.deepEqual(list, [finished, p]);
});

test('row and dock show one square per task, keep distinct ids, underline goals and show real actions', () => {
  const row = projectCard(p, []);
  const panel = projectLayers(p, { active: 'Overview' });
  for (const html of [row, panel]) {
    assert.equal(html.match(/class="sq /g).length, tasks.length);
    for (const state of ['m','r','w','o']) assert.ok(html.includes('class="sq ' + state + '"'));
    assert.match(html, /sq o v" data-ref="core\/t4"/);
    assert.match(html, /20%/);
    assert.match(html, /\$3\.50/);
  }
  const ids = [...(row + panel).matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
  assert.equal(ids.length, new Set(ids).size);
  assert.match(row, /data-action="contribute"/);
  assert.match(projectCard(finished, []), /Suggest a task/);
  assert.doesNotMatch(projectCard(finished, []), /data-action="contribute"/);
  assert.match(projectCard({ ...finished, tasks: [], merged: 0 }, []), /New/);
  for (const tab of tabs) {
    const doc = projectLayers(p, { active: tab });
    assert.ok(doc.includes('id="tab-' + tab + '" role="tab" aria-selected="true"'));
    assert.equal(doc.match(/aria-selected="true"/g).length, 1);
  }
  assert.match(projectLayers(p, { active: 'Tasks' }), /Show all 5/);
  assert.match(projectLayers(p, { active: 'Tasks', expanded: true }), /Show fewer/);
});

test('only the current project’s active work and direct sessions appear, with untrusted text escaped', () => {
  const update = { who: '<script>', ref: 'core/t2', status: '<img src=x>', url: 'javascript:x', at: '2026-12-12T19:00:00Z' };
  const html = projectCard(p, [update, { ...update, ref: 'core/t1', status: 'closed signal' },
    { ...update, direct: true, project: 'end', status: 'other project' },
    { ...update, direct: true, project: 'core', status: 'running checks' }]);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /running checks/);
  assert.doesNotMatch(html, /closed signal|other project|javascript:|<img|<script/);
  assert.equal(html.match(/data-line=/g).length, 2);
  assert.doesNotMatch(projectCard(p, []), /data-line=/);
});

test('the exact task command never silently falls back to another open task', () => {
  const command = 'Do only Swarm task core/t3 for serg1210/swarm#core. If it is unavailable, stop.';
  assert.equal(taskRequest('core', 'core/t3'), command);
  const panel = picked => projectLayers(p, { active: 'Contribute', picked });
  assert.ok(panel('core/t3').includes(command));
  assert.match(panel('core/t3'), /Use any open task/);
  assert.match(panel(null), /Do one Swarm task for serg1210\/swarm#core\./);
  for (const ref of ['core/t1', 'end/t', 'core/evil;echo', 'core/missing']) {
    assert.match(panel(ref), /no longer open/);
    assert.doesNotMatch(panel(ref), /id="cmd"|id="work"/);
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

test('vision and trailer use the actual board and offer a next step even when finished', () => {
  assert.match(visionView({ ...p, vision: '<tag>' }), /&lt;tag&gt;/);
  assert.match(visionView(finished), /Suggest a task/);
  assert.match(trailerView(finished), /Suggest a task/);
  assert.equal(trailerFrames(p)[2][1], 'Next release');
  assert.equal(trailerFrames(p)[3][1], 'Task 4');
  assert.match(trailerFrames(finished)[3][1], /Review/);
});

test('the production page opens on the whole list with a closed dock and no prototype switch', () => {
  const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
  assert.match(html, /<aside id="dock"[^>]*inert/);
  assert.ok(html.indexOf('id="project-rows"') < html.indexOf('id="first-task"'));
  assert.equal(html.match(/class="sort" data-sort=/g).length, 5);
  assert.doesNotMatch(html, /sample-toggle|only-sample|S.selected = m.projects\[0\]/);
  assert.match(html, /prefers-reduced-motion/);
});

test('a quiet claim remains unavailable without showing a spinner or calling the project complete', () => {
  const quiet = { ...p, tasks: [{...tasks[2], state: 'q'}], open: 0, review: 0, merged: 0, working: 0 };
  const row = projectCard(quiet, [{ ref: 'core/t2', status: 'Old update' }]);
  assert.match(row, /class="sq q"/);
  assert.match(row, /no recent signal/);
  assert.doesNotMatch(row, /Finished|Old update|data-action="contribute"/);
  assert.doesNotMatch(projectLayers(quiet, { active: 'Tasks' }), /Work on this/);
});

test('an unconfirmed task cannot appear as available, completed or launchable in the list or detail pane', () => {
  const stale = { ...p, tasks: [{ ...tasks[3], state: 'u' }], open: 0, merged: 0, review: 0, working: 0,
    availabilityKnown: false, reviewsUnknown: true, offline: true };
  const row = projectCard(stale);
  assert.match(row, /Availability unknown/);
  assert.doesNotMatch(row, /Finished|data-action="contribute"/);
  for (const label of ['Open', 'Working', 'With PR']) assert.ok(row.includes('data-label="' + label + '">—'));
  for (const active of tabs) {
    assert.doesNotMatch(projectLayers(stale, { active, picked: stale.tasks[0].ref }), /id="work"|id="cmd"|Work on this/);
  }
});

test('the deployed board waits for live data and keeps direct PR activity separate from agent status', () => {
  const page = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
  assert.match(page, /live: S.live, prsFresh: S.prs/);
  assert.match(page, /S.live \? firstCard\(.*\) : pairedCard\(m.projects\) \|\| pending/);
  // A paired start may use the snapshot for its own task only; the local start checks the board.
  assert.match(page, /p === project \? openPaired\(p, S.pickedRef\) : p/);
  assert.match(page, /kind: 'opened'/);
  assert.match(page, /presence watch --agent codex/);
  assert.ok(page.includes("$('live').textContent = S.live ? 'Checked ' + age"));
  assert.doesNotMatch(page, /function fixtures\(|core\/demo-stream|sample-0/);
});

test('an empty project directs visitors to a real review in that repository or to the maintainer guide', () => {
  const row = (n, extra = {}) => ({ ref: 'core/a', title: 'Fix', state: 'r', pr: { n, ...extra } });
  const project = { ...p, repo: 'org/away', open: 0, tasks: [row(5, { draft: true }), row(-1),
    row('not-a-number'), row(14, { url: 'https://example.org/' }), row(15)] };
  const panel = (extra = {}, picked = null) => projectLayers({ ...project, ...extra }, { active: 'Contribute', picked });
  for (const html of [projectCard(project, []), panel()]) {
    assert.match(html, /https:\/\/github.com\/org\/away\/pull\/14">Read pull request #14/);
    assert.doesNotMatch(html, /example\.org|pull\/5|pull\/15|id="work"/);
  }
  assert.match(panel({ tasks: [] }), /ADOPTING.md">Add a task/);
  assert.doesNotMatch(panel({ availabilityKnown: false }), /Read pull request|Add a task/);
  assert.doesNotMatch(panel({ available: false }), /Read pull request|Add a task/);
  assert.doesNotMatch(panel({}, 'core/gone'), /Read pull request|Add a task|connect --repo/);
});

test('copying a desktop link retains the Codex selection and never shares a pairing secret', () => {
  const html = projectLayers({ ...p, repo: 'org/away' }, { active: 'Contribute', runner: 'codex', paired: true });
  const url = new URL(html.match(/id="desktop-link">([^<]+)/)[1].replaceAll('&amp;', '&'));
  assert.equal(url.searchParams.get('runner'), 'codex');
  assert.equal(url.searchParams.get('task'), 'core/t4');
  assert.equal(url.searchParams.get('projectKey'), 'org/away#core');
  assert.equal(url.hash, '');
});

test('In order holds catalog positions and Stacked groups by state without changing the project', () => {
  const mixed = { ...p, tasks: [tasks[3], tasks[2], tasks[0], tasks[4], tasks[1]] };
  const refs = html => Array.from(html.matchAll(/class="sq [^"]+" data-ref="([^"]+)"/g), x => x[1]);
  const before = mixed.tasks.map(t => t.ref);
  assert.deepEqual(refs(projectCard(mixed)), before);
  assert.deepEqual(refs(projectCard(mixed, [], false, 'stacked')), tasks.map(t => t.ref));
  assert.deepEqual(refs(projectLayers(mixed, { active: 'Overview', mode: 'stacked' })), tasks.map(t => t.ref));
  assert.deepEqual(mixed.tasks.map(t => t.ref), before);
  assert.match(projectCard(mixed), /1 \/ 5 done/);
  assert.match(projectCard(mixed), /width:20%/);
  assert.doesNotMatch(projectCard({ ...mixed, tasks: [], merged: 0 }), /NaN|merged-track|bar-sq/);
});

test('large strips use bounded columns, count every state, and never round unfinished work to 100%', () => {
  const list = Array.from({ length: 1200 }, (_, i) => ({ ref: 'core/a' + i, title: 'Task ' + i, state: 'mrwqou'[i % 6] }));
  const dense = { ...p, tasks: list, merged: 200 };
  for (const mode of ['radar', 'stacked']) {
    const html = projectCard(dense, [], false, mode);
    assert.equal(html.match(/class="bin/g).length, 144);
    assert.equal(html.match(/class="scrub"/g).length, 1);
    assert.match(html, /max="1199"/);
    const counts = {};
    for (const [, key, n] of html.matchAll(/class="slice (\w)" style="flex:(\d+)"/g)) counts[key] = (counts[key] || 0) + Number(n);
    assert.deepEqual(counts, { m: 200, r: 200, w: 200, q: 200, o: 200, u: 200 });
  }
  const almost = list.map((t, i) => ({ ...t, state: i ? 'm' : 'o' }));
  assert.match(projectCard({ ...dense, tasks: almost, merged: 1199 }), /1199 \/ 1200 done/);
  assert.doesNotMatch(projectCard({ ...dense, tasks: almost, merged: 1199 }), /\d%</);
});

test('only task-bound work has a strip shortcut, and activity text stays escaped', () => {
  const entry = { who: 'Alice', ref: 'core/t2', status: 'Testing <img>', at: '2026-12-12T19:00:00Z' };
  const row = projectCard(p, [entry, { ...entry, direct: true, project: 'core' }]);
  assert.equal(row.match(/data-locate="core\/t2"/g).length, 1);
  assert.doesNotMatch(row, /<img>/);
});

test('narrow strips switch to a single keyboard target before buttons shrink below 24px', () => {
  const list = Array.from({ length: 8 }, (_, i) => ({ ref: 'core/item-' + i, title: 'Item ' + i, state: 'o' }));
  assert.equal(projectCard({ ...p, tasks: list.slice(0, 7), merged: 0 }).match(/class="sq o/g).length, 7);
  const strip = projectCard({ ...p, tasks: list, merged: 0 });
  assert.match(strip, /class="scrub"[^>]+max="7"/);
  assert.equal(strip.match(/class="slice o"/g).length, 8);
});

test('inline assignments separate direct sessions, claimed tasks and pending PRs, keeping real task positions', () => {
  const direct = { project: 'core', direct: true, who: 'Sam', status: 'Codex · testing', key: '123', ref: 'core/session-123',
    url: 'https://github.com/serg1210/swarm/issues/120#issuecomment-123' };
  const update = { ref: 'core/t2', who: 'Lee', status: 'Checking <script>', step: 2, total: 3 };
  const card = mode => projectCard(p, [direct, update, { ...direct, repo: 'org/other', who: 'Other' }], false, mode,
    { expanded: true, pin: 'core/t2' });
  const html = card('radar');
  assert.match(html, /aria-expanded="true" aria-controls="drawer-core"/);
  assert.match(html, /Agent activity and open PRs \(3\)/);
  assert.equal(html.match(/data-line=/g).length, 2);
  assert.match(html, /issuecomment-123/);
  assert.doesNotMatch(html, /data-pin="core\/session|Other|<script>/);
  assert.match(html, /Checking &lt;script&gt;/);
  assert.match(html, /step 2 of 3/);
  assert.match(html, /data-pin="core\/t2"\s+aria-pressed="true"/);
  assert.match(html, /class="pin".*left:50%/);
  assert.ok(html.indexOf('Codex · testing') < html.indexOf('data-pin="core/t1"'));
  assert.doesNotMatch(projectCard(finished, [], false, 'radar', { expanded: true, pin: 'end/t' }), /Clear highlight|class="pin"/);
});

test('a drawer limits open task previews, and does not mistake stale data for completion', () => {
  const project = { ...p, working: 0, review: 0, open: 5, merged: 0, tasks: tasks.map(t => ({ ...t, state: 'o' })) };
  const draw = (p, more) => projectCard(p, [], false, 'radar', { expanded: true, more });
  assert.equal(draw(project, false).match(/data-view-task=/g).length, 2);
  assert.match(draw(project, false), /Show 3 more/);
  assert.equal(draw(project, true).match(/data-view-task=/g).length, 5);
  assert.match(draw(finished), /All tasks done/);
  assert.doesNotMatch(draw({ ...project, open: 0, tasks: [{ state: 'u' }] }), /All tasks done|data-view-task/);
});

test('a listed external project whose open tasks are not read yet still offers Contribute', () => {
  const unread = { ...p, key: 'org/lib#lib', repo: 'org/lib', id: 'lib', name: 'lib', open: 0, merged: 0, working: 0, review: 0,
    availabilityKnown: false, tasks: [{ ref: 'lib/a', title: 'A', state: 'u' }] };
  assert.match(projectCard(unread, []), /data-action="contribute"/);
  // An unavailable feed, finished work and the home project keep the quieter action.
  assert.doesNotMatch(projectCard({ ...unread, available: false }, []), /data-action="contribute"/);
  assert.doesNotMatch(projectCard({ ...unread, tasks: [{ ref: 'lib/a', title: 'A', state: 'm' }] }, []), /data-action="contribute"/);
  assert.doesNotMatch(projectCard({ ...unread, repo: 'serg1210/swarm' }, []), /data-action="contribute"/);
});
