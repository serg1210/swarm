import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readActivity, retryAt, accept, freshness } from '../site/activity.mjs';
import { reservePage, nextRead } from '../site/refresh-board.mjs';
import { buildCatalog } from '../src/publish-catalog.mjs';
import { supply } from '../src/refill-queue.mjs';
import { projectLayers } from '../site/project-list.mjs';
import { taskLink } from '../site/target-links.mjs';
import { routeProject } from '../site/route-project.mjs';
import { pairedLauncher, contribute, pairFragment, forgetPair, openPaired } from '../site/join-project.mjs';

test('the website renders current GitHub activity and handles partial refreshes', () => {
  // The page harness installs browser globals. Keep them out of the other tests.
  execFileSync(process.execPath, ['scripts/eval-board.mjs'], {
    cwd: new URL('../', import.meta.url), timeout: 30000,
  });
});

test('two tabs count each fetched page, including incomplete feeds and retries, and recover after one hour', async () => {
  const now = 8_000_000;
  const state = new Map();
  const tab = () => ({ getItem: k => state.get(k), setItem: (k,v) => state.set(k,v) });
  const policy = { now, until: 0, hidden: false };
  const a = tab(), b = tab();
  assert.equal(reservePage(a, { ...policy, hidden: true }), false);
  assert.equal(reservePage(b, { ...policy, until: now + 1 }), false);
  let pages = 0;
  await assert.rejects(readActivity('comments', async () => {
    if (!reservePage(pages % 2 ? a : b, policy)) throw Error('paused');
    pages++;
    return Array(100).fill({ updated_at: new Date(now).toISOString() });
  }, now), /paused/);
  assert.equal(pages, 12);
  assert.equal(reservePage(b, { ...policy, now: now + 3599999 }), false);
  assert.equal(reservePage(a, { ...policy, now: now + 3600000 }), true);
});

test('shared feed suppresses fallback. Failure does not change its age or mark old agents live', () => {
  const now = 8_000_000, state = {};
  const sample = { at: now, rows: [], source: 'pages' };
  accept(state, { comments: sample, pulls: sample }, now);
  assert.equal(nextRead([state.comments], { now, until: 0, hidden: false, requests: [] }, 120000).poll, false);
  assert.equal(accept(state, { comments: { at: now + 1, rows: null } }, now + 1), false);
  assert.equal(state.comments.at, now);
  const status = freshness(state, now + 125000);
  assert.equal(status.prs, true);
  assert.equal(status.signals, false);
  const headers = new Headers({ 'retry-after': '5', 'x-ratelimit-reset': String(now / 1000 + 30) });
  for (const code of [403, 429]) assert.equal(retryAt(headers, code, now), now + 31000);
});

test('registry additions and removals isolate duplicate task IDs and preserve local history', async () => {
  const home = 'serg1210/swarm', other = 'org/app', ref = 'core/fix';
  const projects = [home, other].map(repo => ({ repo, name: repo, project: 'core' }));
  const task = { ref, title: 'Fix', size: 'S', state: 'open' };
  const local = { id: 'core', tasks: [task], history: [{ ref: 'core/old' }] };
  const original = structuredClone(local);
  const load = async e => ({ ...local, repo: e.repo, repoId: 123, tasks: [{ ...task, run: 'ignored' }] });
  const rows = await buildCatalog({ projects }, [local], load);
  assert.deepEqual(local, original);
  assert.deepEqual(rows[0].history, original.history);
  assert.equal(rows[1].history, undefined);
  assert.equal(rows[1].repoId, 123);
  assert.deepEqual(rows[1].tasks, [task]);
  const query = taskLink(other, ref);
  assert.equal(routeProject(query, await buildCatalog({ projects: [projects[0]] }, [local], load), 'claude'), null);
  const cards = rows.map(p => ({ ...p, tasks: [{ ...task, state: 'o' }] }));
  assert.equal(routeProject(query, rows.map(p => ({ ...p, project: p.id, available: true })), 'codex').repo, other);
  const page = projectLayers(cards[1], { picked: ref, runner: 'codex' });
  assert.match(page, /connect --runner codex/);
  assert.ok(page.includes('id="desktop-link">https://serg1210.github.io/swarm/' + query.replaceAll('&', '&amp;') + '&amp;runner=codex<'));
  for (const p of cards) {
    const html = projectLayers({ ...p, tasks: [{ ...task, state: 'r', pr: { n: 7 } }] }, {});
    assert.ok(html.includes('https://github.com/' + p.repo + '/pull/7'));
  }
});

test('a failed board read is distinguishable from an empty board', async () => {
  const result = await supply([{ repo: 'org/offline', project: 'core' }], async () => { throw Error('offline'); });
  assert.deepEqual(result.unreachable, ['org/offline']);
  assert.equal(result.count, 0);
  assert.deepEqual(result.candidates, []);
});

test('denied loopback access and invalid pairing cannot falsely report a start', async () => {
  const choice = { repo: 'org/app', ref: 'core/a', runner: 'codex' };
  assert.equal(pairedLauncher('#pair=99999.' + 'a'.repeat(64)), null);
  const launch = pairedLauncher('#pair=5000.' + 'a'.repeat(64), async () => { throw Error('blocked'); }, assert.fail);
  const result = await contribute(choice, [{ ...choice, state: 'open' }], true, launch);
  assert.equal(result.state, 'fallback');
  // A refused first attempt (an unanswered local network prompt) can be retried with the same pairing.
  let calls = 0;
  const retry = pairedLauncher('#pair=5000.' + 'a'.repeat(64),
    async () => (++calls === 1 ? Promise.reject(Error('blocked')) : { status: 202, json: async () => ({ login: 'me' }) }), () => {});
  assert.equal((await contribute(choice, [{ ...choice, state: 'open' }], true, retry)).state, 'fallback');
  assert.equal((await contribute(choice, [{ ...choice, state: 'open' }], true, retry)).state, 'sent');
});

test('the home project is recognized without an issue-feed request', async () => {
  const { trackProposal } = await import('../site/track-project.mjs');
  const repo = 'serg1210/swarm';
  const [listed] = await buildCatalog({ projects: [{ repo, project: 'core', name: 'Swarm core' }] },
    [{ id: 'core', tasks: [] }]);
  let requests = 0;
  const result = await trackProposal({ repo, id: 1461940868 }, async () => {
    requests++;
    throw Error('offline');
  }, [{ repo: listed.repo, id: listed.repoId }]);
  assert.deepEqual(result, { state: 'listed', url: 'https://github.com/' + repo });
  assert.equal(requests, 0);
});

test('the empty queue points to an open review in the selected repository only', () => {
  const task = n => ({ ref: 'core/t' + n, state: 'r', pr: { n, url: 'https://example.org/' } });
  const tasks = [{ ...task(4), pr: { n: 4, draft: true } }, task(8)];
  const panel = fields => projectLayers({ id: 'core', name: 'Tools', repo: 'team/tools', tasks, ...fields }, {})
    .split('<div class="progress">')[0];
  assert.ok(panel({}).includes('https://github.com/team/tools/pull/8'));
  assert.doesNotMatch(panel({}), /example\.org|pull\/4|id="work"/);
  assert.doesNotMatch(panel({ reviewsUnknown: true }), /Read pull request/);
  assert.doesNotMatch(panel({ available: false }), /Read pull request|id="work"/);
});

test('an expired pairing says so', async () => {
  const { pairTask } = await import('../src/connect.mjs');
  const errors = [];
  const original = console.error;
  console.error = m => errors.push(m);
  try {
    await pairTask({ repo: 'org/app', ref: 'core/a', runner: 'codex', login: 'me' }, assert.fail, 20);
    await new Promise(r => setTimeout(r, 60));
    assert.match(errors.join('\n'), /expired.*swarm connect/);
  } finally {
    console.error = original;
  }
});

test('a pairing survives a reload of the same task link until it is used or expires', async () => {
  const state = new Map();
  const tab = { getItem: k => state.get(k) ?? null, setItem: (k, v) => state.set(k, v), removeItem: k => state.delete(k) };
  const hash = '#pair=5000.' + 'a'.repeat(64), search = '?task=core/a', now = 1_000_000;
  assert.deepEqual(pairFragment(tab, hash, search, now), { hash, until: now + 600000 });
  assert.equal(pairFragment(tab, '', search, now + 1000).hash, hash);
  assert.equal(pairFragment(tab, '', search + '&tab=overview&order=status', now + 1000).hash, hash);
  // The connect command always names the project. The page leaves the home project out.
  for (const full of ['?task=core/a&projectKey=serg1210%2Fswarm%23core', '?projectKey=serg1210/swarm%23core&task=core/a&tab=overview']) {
    assert.equal(pairFragment(tab, '', full, now + 1000).hash, hash);
  }
  for (const other of ['?task=core/b', search + '&runner=codex', search + '&projectKey=org/app%23core', search + '&task=core/b', '']) {
    assert.equal(pairFragment(tab, '', other, now + 1000), null, other);
  }
  assert.equal(state.size, 1);
  assert.equal(pairFragment(tab, '', search, now + 600000), null);
  assert.equal(state.size, 0);
  pairFragment(tab, hash, search, now);
  forgetPair(tab);
  assert.equal(pairFragment(tab, '', search, now), null);
  // Blocked storage still allows the link that opened the page.
  assert.equal(pairFragment(undefined, hash, search, now).hash, hash);
  assert.equal(pairFragment(undefined, '', search, now), null);
  // The local server answers 410 once the link is used or expired.
  let gone = 0;
  const used = pairedLauncher(hash, async () => ({ status: 410 }), assert.fail, () => gone++);
  const choice = { repo: 'org/app', ref: 'core/a', runner: 'codex' };
  assert.equal((await contribute(choice, [{ ...choice, state: 'open' }], true, used)).state, 'fallback');
  assert.equal(gone, 1);
  // A closed local server refuses the connection (fetch throws a TypeError); a timeout keeps the pairing.
  const closed = pairedLauncher(hash, async () => { throw new TypeError('Failed to fetch'); }, assert.fail, () => gone++);
  assert.equal((await contribute(choice, [{ ...choice, state: 'open' }], true, closed)).state, 'fallback');
  assert.equal(gone, 2);
  const slow = pairedLauncher(hash, async () => { throw new DOMException('timed out', 'TimeoutError'); }, assert.fail, () => gone++);
  assert.equal((await contribute(choice, [{ ...choice, state: 'open' }], true, slow)).state, 'fallback');
  assert.equal(gone, 2);
  // A connected computer that is still running a task answers 423: the pairing stays and the page can say why.
  let busy = 0;
  const running = pairedLauncher(hash, async () => ({ status: 423 }), assert.fail, () => gone++, () => busy++);
  assert.equal((await contribute(choice, [{ ...choice, state: 'open' }], true, running)).state, 'fallback');
  assert.deepEqual([gone, busy], [2, 1]);
});

test('a paired task can start when the hourly GitHub read budget is used up', () => {
  const p = { id: 'core', repo: 'org/app', availabilityKnown: false,
    tasks: [{ ref: 'core/a', title: 'Fix A', state: 'u' }, { ref: 'core/b', title: 'Fix B', state: 'w' }] };
  const panel = (project, paired) => projectLayers(project, { picked: project.tasks[0].ref, runner: 'codex', paired });
  assert.match(panel(p, false), /Checking which tasks are open/);
  assert.doesNotMatch(panel(p, false), /id="work"/);
  assert.match(panel(openPaired(p, 'core/a'), true), /id="work"[^>]*Fix A.*Your computer checks that the task is open before it starts\./s);
  assert.doesNotMatch(panel({ ...p, availabilityKnown: true, tasks: [{ ref: 'core/a', title: 'Fix A', state: 'o' }] }, true), /checks that the task is open/);
  // Only the paired task opens, and stale evidence that a task is taken still wins.
  assert.deepEqual(openPaired(p, 'core/a').tasks.map(t => t.state), ['o', 'w']);
  assert.deepEqual(openPaired(p, 'core/b').tasks.map(t => t.state), ['u', 'w']);
  const entry = q => [{ project: 'core', repo: 'org/app', available: true,
    tasks: q.tasks.map(t => ({ repo: 'org/app', ref: t.ref, state: t.state === 'o' ? 'open' : 'unavailable' })) }];
  const search = '?task=core/a&projectKey=org%2Fapp%23core';
  assert.equal(routeProject(search, entry(p), 'codex'), null);
  assert.equal(routeProject(search, entry(openPaired(p, 'core/a')), 'codex').ref, 'core/a');
});

test('a connected computer starts any listed task for its runner, one at a time, and stays paired', async () => {
  const { pairDevice } = await import('../src/connect.mjs');
  const started = [];
  let finish;
  const pair = await pairDevice({ runner: 'codex', login: 'me', listed: c => c.repo === 'org/app' },
    choice => { started.push(choice); return new Promise(r => { finish = r; }); });
  try {
    const { origin, hash, searchParams } = new URL(pair.url);
    assert.equal(searchParams.get('runner'), 'codex');
    const [port, token] = hash.slice('#device='.length).split('.');
    const post = (choice, auth = token) => fetch('http://127.0.0.1:' + port + '/start', {
      method: 'POST', body: JSON.stringify(choice),
      headers: { Origin: origin, 'Content-Type': 'application/json', Authorization: 'Bearer ' + auth },
    }).then(r => r.status);
    const a = { repo: 'org/app', ref: 'core/a', runner: 'codex' };
    assert.equal(await post(a, 'f'.repeat(64)), 403);
    assert.equal(await post({ ...a, repo: 'other/app' }), 409); // not a listed project
    assert.equal(await post({ ...a, runner: 'claude' }), 409);  // not the runner this computer checked
    assert.equal(await post({ ...a, ref: '../a' }), 409);
    assert.equal(await post(a), 202);
    assert.equal(await post({ ...a, ref: 'core/b' }), 423);      // the first run is still going
    finish();
    await new Promise(r => setTimeout(r, 20));
    assert.equal(await post({ ...a, ref: 'core/b', extra: 'ignored' }), 202);
    assert.deepEqual(started, [a, { ...a, ref: 'core/b' }]);
    finish();
  } finally {
    pair.close();
  }
});

test('a device pairing follows the tab to any task for eight hours', () => {
  const state = new Map();
  const tab = { getItem: k => state.get(k) ?? null, setItem: (k, v) => state.set(k, v), removeItem: k => state.delete(k) };
  const hash = '#device=5000.' + 'a'.repeat(64), now = 1_000_000, hours = 3600000;
  const expected = { hash, until: now + 8 * hours, device: true, runner: 'codex' };
  assert.deepEqual(pairFragment(tab, hash, '?runner=codex', now), expected);
  assert.deepEqual(pairFragment(tab, '', '?task=core/b', now + hours), expected);
  assert.equal(pairFragment(tab, '', '', now + 8 * hours), null);
  assert.equal(state.size, 0);
  assert.ok(pairedLauncher(hash, assert.fail, assert.fail));
});
