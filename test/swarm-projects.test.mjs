import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import {
  samples,
  xInvite,
  shareAddress,
  shareCards,
  repository,
  draft,
  unpack,
  escapeHTML,
  filterProjects,
  elapsed,
  forecastScenario
} from '../site/swarm-model.mjs';
import { networkFacts, projectList } from '../site/swarm-bridge.mjs';

test('invitations round-trip unusual text without accepting links to foreign hosts', () => {
  const made = draft({ name: 'Ada & friends', v: '0.4', goal: 'See <photos> and 🌱', repo: 'Ada/photo' });
  assert.deepEqual(unpack(made.id), made);
  assert.equal(unpack('draft:unparseable'), null);
  assert.equal(unpack('draft:' + encodeURIComponent('[{},null]')), null);
  assert.equal(repository('https://github.com/Ada/pic.git'), 'Ada/pic');
  for (const pasted of ['github.com/Ada/pic', 'http://www.github.com/Ada/pic/', 'https://github.com/Ada/pic/issues/4?q=1#top'])
    assert.equal(repository(pasted), 'Ada/pic');
  assert.equal(repository('https://example.com/Ada/pic'), null);
  assert.equal(repository('Ada/pic?x'), null);
  assert.equal(draft({ ...made, v: 'Alpha' }), null);
  assert.equal(escapeHTML('"><img>'), '&quot;&gt;&lt;img&gt;');
});
test('X drafts keep the project URL separate from the description and fit long names', () => {
  const url = 'https://serg1210.github.io/swarm/?view=project&id=A%2FB%23kit&via=invite&version=1.2';
  const draft = (p) => new URL(xInvite(p, url)).searchParams;
  const params = draft({ name: 'A & B', goal: 'Make C++ easier #1 &via=test', available: true });
  assert.equal(params.get('url'), url);
  assert.equal(params.get('text'), 'I am building A & B with people I’ve never met.\n\nMake C++ easier #1 &via=test\n\nBuild it with me ↓');
  assert.equal(params.size, 2);
  const long = draft({ name: '🌱'.repeat(200), goal: '愛'.repeat(300), complete: true, available: true });
  assert.ok(Array.from(long.get('text')).reduce((n, c) => n + (c.codePointAt(0) > 0x10ff ? 2 : 1), 24) <= 280);
  assert.doesNotMatch(long.get('text'), /Help build|�/);
  assert.equal(long.get('url'), url);
});
test('every featured project has a crawler-readable card and its own 1200×630 PNG', () => {
  const site = 'https://serg1210.github.io/swarm/';
  const images = new Set();
  for (const [key, card] of Object.entries(shareCards)) {
    const url = shareAddress(site, key, 'fallback', '1.3');
    assert.equal(url, site + 'join/' + card.slug + '.html?version=1.3');
    const html = readFileSync(new URL('../site/join/' + card.slug + '.html', import.meta.url), 'utf8');
    const image = site + 'join/' + card.slug + '.png';
    assert.ok(html.includes('name="twitter:card" content="summary_large_image"'));
    assert.ok(html.includes('name="twitter:image" content="' + image + '"'));
    assert.ok(html.includes('property="og:image" content="' + image + '"'));
    assert.ok(html.includes(encodeURIComponent(key)));
    const png = readFileSync(new URL('../site/join/' + card.slug + '.png', import.meta.url));
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
    images.add(png.toString('base64'));
    const post = new URL(xInvite({ id: key, name: card.title }, url)).searchParams;
    assert.match(post.get('text'), /^I am building .* with people I’ve never met/);
    assert.ok(post.get('text').includes(card.title));
    assert.equal(post.get('url'), url);
  }
  assert.equal(images.size, Object.keys(shareCards).length);
  assert.equal(shareAddress(site, 'another/repo#core', 'direct'), 'direct');
});
test('sort and search release benefits without mutating featured order', () => {
  assert.equal(filterProjects(samples, 'private', 'Games', 'people')[0].id, 'afterhours');
  assert.equal(filterProjects(samples, '', '', 'soon')[0].id, 'looproom');
  assert.equal(samples[0].id, 'afterhours');
});
test('estimates reserve review time, use minutes, require simulated data', () => {
  assert.equal(forecastScenario(samples[2], 91), 25);
  assert.equal(forecastScenario(samples[0], 10000), 405);
  assert.equal(forecastScenario({ ...samples[0], sim: false }, 100), null);
  assert.equal(forecastScenario(samples[0], -1), null);
});
test('paused work preserves progress', () => {
  assert.equal(elapsed({ at: 2000, spent: 1000, active: false }, 9000), 1000);
  assert.equal(elapsed({ at: 2000, spent: 1000, active: true }, 9000), 8000);
});
test('matching task names never cross repository boundaries, unknown activity stays unknown', () => {
  const base = {
    name: 'Kit',
    id: 'tools',
    tasks: [{ ref: 'tools/try', state: 'o', title: 'Check' }],
    merged: 0,
    milestones: [],
    available: true,
    availabilityKnown: true
  };
  const projects = ['a/tools', 'b/tools'].map((repo, i) => ({
    ...base,
    key: repo + '#tools',
    repo,
    offline: !!i,
    availabilityKnown: !i
  }));
  const groups = new Map(
    projects.map(({ repo }, i) => [
      repo,
      {
        live: i
          ? []
          : [
              { who: 'Ada', ref: 'tools/try' },
              { who: 'ada', ref: 'tools/try' }
            ],
        events: []
      }
    ])
  );
  const [one, two] = projectList({ projects, groups });
  assert.equal(one.count, 1);
  assert.equal(one.eligible, true);
  assert.equal(two.eligible, false);
  assert.equal(two.count, null);
  assert.equal(two.live.length, 0);
});

test('project gallery distinguishes withdrawn, verified, expiring and preview builds', async () => {
  const { publicBuild } = await import('../site/project-list.mjs');
  const now = Date.parse('2026-03-05T00:00:00Z');
  const demo = 'https://example.com/preview';
  const delivery = {
    state: 'available',
    url: 'https://example.com/release',
    build: '42',
    verifiedAt: '2026-03-04T00:00:00Z'
  };
  assert.deepEqual(publicBuild({ delivery, demo }, now), { url: delivery.url, verified: true });
  assert.equal(publicBuild({ delivery: { ...delivery, state: 'withdrawn' }, demo }, now).withdrawn, true);
  assert.equal(
    publicBuild({ delivery: { ...delivery, expiresAt: delivery.verifiedAt }, demo }, now).withdrawn,
    true
  );
  assert.deepEqual(publicBuild({ delivery: { ...delivery, verifiedAt: '2027-01-01' }, demo }, now), {
    url: demo,
    verified: false
  });
  for (const url of ['http://example.com', 'https://me:password@example.com/', 'javascript:alert(1)']) {
    assert.equal(publicBuild({ delivery: { ...delivery, url }, demo: url }, now).url, '');
  }
});

test('direct check-ins, receipts and activity stay attached to their own project', () => {
  const repo = 'owner/repo';
  const task = { ref: 'test/example', title: 'Fix a typo', state: 'm' };
  const projects = [
    { id: 'test', name: 'Examples', key: repo + '#test', repo, merged: 1, tasks: [task], milestones: [] }
  ];
  const live = [
    { direct: true, ref: 'test/session-1', project: 'test', who: 'Ada', phase: 'testing' },
    { direct: true, ref: 'other/session-2', project: 'other', who: 'Lin', phase: 'coding' }
  ];
  const events = [{ kind: 'merged', ref: task.ref, pr: 9, receipt: { handle: 'Grace' } }];
  const groups = new Map([[repo, { live, events }]]);
  const [project] = projectList({ projects, groups });
  assert.equal(project.count, 1);
  assert.deepEqual(
    project.live.map((a) => a.who),
    ['Ada', 'Grace']
  );
  assert.equal(project.live[1].pr, 9);
  assert.equal(project.pct, 100);
  assert.equal(project.eligible, false);
});

test('only a published task can be previewed while checking availability', () => {
  const repo = 'owner/repo';
  const task = { ref: 'test/example', title: 'Try this', state: 'u', published: true };
  const project = {
    id: 'test',
    name: 'Examples',
    key: repo + '#test',
    repo,
    merged: 0,
    tasks: [task],
    milestones: [],
    available: true,
    availabilityKnown: false,
    offline: true
  };
  const groups = new Map([[repo, { live: [], events: [] }]]);
  const read = () => projectList({ projects: [project], groups })[0];
  assert.equal(read().previewTask.ref, task.ref);
  for (const [agent, field] of [['claude', 'q'], ['codex', 'prompt']]) {
    const draft = new URL(read().open(agent)).searchParams.get(field);
    assert.equal(draft, read().prompt(agent));
    assert.match(draft, /Do not start it until I approve/);
    assert.ok(draft.includes('--repo owner/repo --task test/example --runner ' + agent));
  }
  assert.equal(read().open('opencode'), null);
  assert.match(read().prompt('opencode'), /--runner opencode/);
  assert.equal(read().eligible, false);
  assert.equal(read().count, null);
  // A task somebody already sent a change for is never offered, even while GitHub does not answer.
  groups.get(repo).events.push({ kind: 'submitted', ref: task.ref, pr: 7, who: 'sam', t: '2026-01-01T00:00:00Z' });
  assert.ok(!read().previewTask);
  groups.get(repo).events.pop();
  task.published = null;
  assert.ok(!read().previewTask);
  assert.ok(!read().open('claude'));
  assert.ok(!read().prompt('opencode'));
  task.published = true;
  project.available = false;
  assert.ok(!read().previewTask);
});

test('network totals stay unknown until GitHub has been read', () => {
  const groups = new Map([['serg1210/swarm', { projects: [{ offline: true, reviewsUnknown: true }], repoPulls: [] }]]);
  assert.deepEqual(networkFacts({ groups, active: 0 }, {}), { active: null, review: null, merged: null, people: [] });
  groups.set('serg1210/swarm', { projects: [{ offline: false }], repoPulls: [{}, {}] });
  const known = networkFacts({ groups, active: 3, overall: { total: 9 } }, { fame: [{ handle: 'ada', tasks: 2 }] });
  assert.deepEqual([known.active, known.review, known.merged, known.people[0].who], [3, 2, 9, 'ada']);
});
