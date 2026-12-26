// A run that finds nothing to claim must still leave the project something to work on: a task
// drafted from an issue, or a proven defect filed as one. Real git and real checks, a fake GitHub.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-refill-'));
process.env.SWARM_HOME = path.join(home, 'swarm');
// Progress lines go to stderr: on stdout they can corrupt the results `node --test` reads there.
const { setLogSink } = await import('../src/util.mjs');
setLogSink((line) => process.stderr.write(line + '\n'));
const { refillQueue, probeRoom, acceptFinding, probePrompt, DRAFT_ATTEMPTS, PROPOSAL_LIMIT } = await import('../src/issue-tasks.mjs');
const { planFromIssues, mayProbe } = await import('../src/cli.mjs');
const { draftHeld, lifetime } = await import('../src/draft-holds.mjs');
const { runResult, countOutcome, sessionCounts } = await import('../src/run-result.mjs');
const { readHistory, lastProblem } = await import('../src/history.mjs');
/** What the planning runs so far left in this machine's history; the file is then emptied for the next test. */
const traces = () => {
  const file = path.join(process.env.SWARM_HOME, 'history.jsonl');
  const rows = readHistory(file);
  fs.rmSync(file, { force: true });
  return rows;
};
const { buildBriefing } = await import('../src/briefing.mjs');
const { loadProject } = await import('../src/project.mjs');

const sh = (cwd, cmd, ...args) => spawnSync(cmd, args, { cwd, encoding: 'utf8' });
const git = (cwd, ...args) => assert.equal(sh(cwd, 'git', '-c', 'user.email=t@t', '-c', 'user.name=t', ...args).status, 0, args.join(' '));
test.after(() => fs.rmSync(home, { recursive: true, force: true }));

const TASKS = '.swarm/projects/core/tasks';
const proof = "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { add } from '../../../../src/add.mjs';\ntest('adds', () => assert.equal(add(2, 3), 5));\n";
const spec = { title: 'Add numbers', outcome: 'add() returns the sum', goal: 'Make add() add.', acceptance: ['add(2, 3) is 5'], paths: ['src/add.mjs'] };
const target = { repo: 'acme/tools', project: 'core' };
const person = (number, title, extra = {}) => ({ number, id: 1000 + number, state: 'open', locked: false, assignees: [], labels: [], author_association: 'OWNER', title, body: 'Please fix.', html_url: `https://github.com/acme/tools/issues/${number}`, ...extra });

let worlds = 0;
/** A repository whose add() subtracts, and a GitHub that holds `issues` and files new ones. */
function world(issues, { canPush = true } = {}) {
  const src = fs.mkdtempSync(path.join(home, 'src-'));
  fs.writeFileSync(path.join(src, 'README'), `world ${worlds++}\n`); // its own base commit, so its own holds
  fs.mkdirSync(path.join(src, TASKS), { recursive: true });
  fs.mkdirSync(path.join(src, 'src'));
  fs.writeFileSync(path.join(src, '.swarm/projects/core/project.json'), JSON.stringify({ name: 'Core', verify: [{ name: 'unit', run: 'true' }] }));
  fs.writeFileSync(path.join(src, 'src/add.mjs'), 'export const add = (a, b) => a - b;\n');
  git(src, 'init', '-q', '-b', 'main');
  git(src, 'add', '-A');
  git(src, 'commit', '-qm', 'base');
  const mirror = { dir: src, branch: 'main', projects: [loadProject(src, 'core')], base: sh(src, 'git', 'rev-parse', 'HEAD').stdout.trim() };
  const board = {
    repo: 'acme/tools', repoPath: 'repos/acme/tools', issues, closed: [], filed: [], proposed: [],
    canPush: async () => canPush,
    proposeTask: async ({ task }) => (board.proposed.push(task), { id: 50, where: 'https://github.com/acme/tools/pull/50' }),
    async api(method, url, body) {
      if (method === 'POST' && url.endsWith('/issues')) {
        const issue = person(90 + board.filed.length, body.title, { body: body.body });
        board.filed.push(issue);
        board.issues.push(issue);
        return issue;
      }
      assert.equal(method, 'GET');
      if (url.includes('/issues?state=closed')) return board.closed;
      if (url.includes('/issues?')) return board.issues;
      if (url.includes('/pulls?')) return [];
      if (url.endsWith('/commits/main')) {
        if (board.unreadOnce) throw Error((board.unreadOnce = false, '502'));
        return { sha: board.head ?? mirror.base };
      }
      throw Error('Unexpected URL ' + url);
    },
  };
  return { repo: { slug: path.basename(src), url: src }, mirror, board, identity: { id: 'w1' }, config: {} };
}

/** An agent that follows `plan`: what to do for each issue number, and what to do when testing. */
function agent(plan) {
  const seen = [];
  const write = (cwd, file, text) => {
    fs.mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true });
    fs.writeFileSync(path.join(cwd, file), text);
  };
  return { seen, name: 'fake', runAgent: async ({ cwd, prompt }) => {
    const number = /^You are testing/.test(prompt) ? 'probe' : Number(/GitHub issue #(\d+)/.exec(prompt)[1]);
    seen.push(number);
    const act = plan[number] ?? 'nothing';
    if (typeof act === 'object') return act;
    if (number === 'probe' && act !== 'nothing') {
      write(cwd, `${TASKS}/found.test.mjs`, act === 'passes' ? proof.replace('add(2, 3), 5', 'add(3, 3), 0') : proof);
      write(cwd, '.swarm-found.json', JSON.stringify({ title: act === 'mentions' ? 'Ask @someone about add()' : 'add() subtracts', problem: 'add(a, b) in src/add.mjs returns a - b. Its name says it adds.' }));
      if (act === 'fixes') write(cwd, 'src/add.mjs', 'export const add = (a, b) => a + b;\n');
    } else if (act === 'draft') {
      write(cwd, `${TASKS}/issue-${number}.test.mjs`, proof);
      write(cwd, '.swarm-issue-task.json', JSON.stringify(spec));
    }
    return { ok: true, usage: { costUsd: 0.1 } };
  } };
}

/** The run's empty-queue step, as `swarm run` calls it. */
const refill = (here, runner) => planFromIssues(here, runner, target, { 'unsafe-no-sandbox': true, 'budget-usd': 1, 'timeout-minutes': 1 });

test('an issue that yields no task does not end the run: the next one is drafted', async () => {
  const here = world([person(7, '[P0] Rework the protocol'), person(8, 'add() subtracts')]);
  const runner = agent({ 8: 'draft' });
  traces();
  const outcomes = await refill(here, runner);
  assert.deepEqual(outcomes.map((o) => [o.issue, o.status]), [[7, 'failed'], [8, 'proposed']]);
  // Each agent run leaves a line in the history: what it worked on, what it cost and what it left.
  // Why a draft was refused stays in the log, since it can quote the issue.
  const rows = traces();
  assert.deepEqual(rows.map((r) => [r.task, r.status, r.runner, r.usage.costUsd, r.where, r.error]), [
    ['core/issue-7', 'failed', 'fake', 0.1, undefined, undefined],
    ['core/issue-8', 'proposed', 'fake', 0.1, outcomes[1].where, undefined],
  ]);
  assert.equal(rows.every((r) => r.repo === here.repo.slug && !Number.isNaN(Date.parse(r.ts))), true);
  assert.deepEqual(runner.seen, [7, 8]);
  assert.deepEqual(here.board.proposed.map((t) => t.ref), ['core/issue-8']);
  assert.equal(here.board.filed.length, 0);
  // Daily runs: #7 stays out of the way tomorrow and comes back within the week.
  const held = { ...here, project: here.mirror.projects[0], issue: here.board.issues[0] };
  assert.ok(draftHeld(held, Date.now() + 24 * 60 * 60 * 1000));
  assert.ok(!draftHeld(held, Date.now() + lifetime + 1));
});

test('a draft is proven on any Node, and the task keeps the command its check is pinned to', async () => {
  // Node 23 and later print another format by default: the proposal above and this one need TAP asked for.
  const here = world([person(8, 'add() subtracts')]);
  assert.deepEqual((await refill(here, agent({ 8: 'draft' }))).map((o) => o.status), ['proposed']);
  assert.deepEqual(here.board.proposed[0].verify.map((v) => v.run), [`node --test ${TASKS}/issue-8.test.mjs`]);
});

test('with no issue to draft from, a maintainer\'s run proves a defect, files it and drafts its task', async () => {
  const here = world([]);
  const runner = agent({ probe: 'finds', 90: 'draft' });
  traces();
  const outcomes = await refill(here, runner);
  assert.deepEqual(outcomes.map((o) => o.status), ['found', 'proposed']);
  assert.deepEqual(runner.seen, ['probe', 90]);
  assert.deepEqual(traces().map((r) => [r.task, r.status, r.where]), [['core/found', 'found', outcomes[0].where], ['core/issue-90', 'proposed', outcomes[1].where]]);
  const [issue] = here.board.filed;
  assert.equal(issue.title, 'add() subtracts');
  assert.match(issue.body, /Nothing has been fixed/);
  assert.ok(issue.body.includes(proof.trimEnd()));
  assert.match(issue.body, /<!-- swarm:found w1 -->$/);
  assert.deepEqual(here.board.proposed.map((t) => t.ref), ['core/issue-90']);
});

test('nothing is filed for a proof that passes, a fix, a mention or an agent that found nothing', async () => {
  for (const probe of ['passes', 'fixes', 'mentions', 'nothing', { ok: false, started: true, error: 'runtime' }]) {
    const here = world([]);
    const outcomes = await refill(here, agent({ probe }));
    assert.deepEqual(outcomes.map((o) => o.status), ['failed'], String(probe));
    assert.equal(here.board.filed.length, 0, String(probe));
    assert.equal(here.board.proposed.length, 0);
  }
});

test('a volunteer\'s run and an unread board file nothing and start no agent', async () => {
  const volunteer = world([], { canPush: false });
  const runner = agent({ probe: 'finds' });
  assert.deepEqual(await refill(volunteer, runner), []);
  const offline = world([]);
  offline.board.api = async () => { throw Error('offline'); };
  assert.equal(await mayProbe(offline, target), false);
  assert.deepEqual(await refill(offline, runner), []);
  // One failed read is enough: issues that could not be listed may be there, and they come first.
  const flaky = world([]);
  const { api } = flaky.board;
  let reads = 0;
  flaky.board.api = async (...args) => { if (reads++ === 0) throw Error('flaky'); return api(...args); };
  assert.deepEqual(await refill(flaky, runner), []);
  assert.deepEqual(runner.seen, []);
});

test('the same defect is not filed twice, and code that gave nothing is not tested again', async () => {
  // An open finding stops testing, whether or not its task is drafted yet: the defect is still in the code.
  const finding = person(9, 'add() subtracts', { body: 'x\n<!-- swarm:found w1 -->' });
  const open = world([finding]);
  const runner = agent({ probe: 'finds' });
  assert.deepEqual((await refill(open, runner)).map((o) => [o.issue, o.status]), [[9, 'failed']]);
  assert.deepEqual(runner.seen, [9]);
  assert.equal(open.board.filed.length, 0);

  const quiet = world([]);
  const idle = agent({ probe: 'passes' });
  const [first] = await refill(quiet, idle);
  assert.match(first.reason, /proves nothing \(this code is not tested again for 7 days\)/);
  assert.equal(await mayProbe(quiet, target), false);
  assert.deepEqual(await refill(quiet, idle), []);
  assert.deepEqual(idle.seen, ['probe']);
});

test('a finding GitHub refuses, or one another run filed first, leaves the run without an issue', async () => {
  const refused = world([]);
  const { api } = refused.board;
  refused.board.api = async (method, ...rest) => { if (method === 'POST') throw Error('503'); return api(method, ...rest); };
  const [outcome] = await refill(refused, agent({ probe: 'finds' }));
  assert.deepEqual([outcome.status, outcome.reason], ['failed', 'GitHub did not accept the issue']);
  assert.equal(await mayProbe(refused, target), true); // nothing was wrong with the code or the proof

  const raced = world([]);
  const racer = agent({ probe: 'finds' });
  const run = racer.runAgent;
  racer.runAgent = async (job) => { const res = await run(job); raced.board.issues.push(person(9, 'add() subtracts', { body: '<!-- swarm:found w2 -->' })); return res; };
  const outcomes = await refill(raced, racer);
  assert.match(outcomes[0].reason, /another finding was filed meanwhile/);
  assert.equal(raced.board.filed.length, 0);
});

test('a merge that lands during the run ends the planning: nothing more is spent on the old code', async () => {
  // Seen live: four agent runs, three drafts and a finding, all thrown away at the last check.
  const moved = (here, plan) => {
    const runner = agent(plan);
    const run = runner.runAgent;
    runner.runAgent = async (job) => { const res = await run(job); here.board.head = 'f'.repeat(40); return res; };
    return runner;
  };
  const drafting = world([person(7, 'add() subtracts'), person(8, 'add() subtracts twice')]);
  const drafter = moved(drafting, { 7: 'draft', 8: 'draft', probe: 'finds' });
  const outcomes = await refill(drafting, drafter);
  assert.deepEqual(outcomes.map((o) => [o.issue, o.status, o.stale]), [[7, 'failed', true]]);
  assert.deepEqual(drafter.seen, [7]);
  const testing = world([]);
  const tester = moved(testing, { probe: 'finds' });
  assert.deepEqual((await refill(testing, tester)).map((o) => [o.status, o.stale]), [['failed', true]]);
  assert.equal(testing.board.filed.length + drafting.board.proposed.length, 0);
  assert.equal(await mayProbe(testing, target), true); // nothing was wrong with the code or the proof: no hold
  // A branch that could not be read once says nothing about the next issue: planning goes on.
  const flaky = world([person(7, 'add() subtracts'), person(8, 'add() subtracts twice')]);
  flaky.board.unreadOnce = true;
  assert.deepEqual((await refill(flaky, agent({ 7: 'draft', 8: 'draft' }))).map((o) => [o.issue, o.status, o.stale]), [[7, 'failed', undefined], [8, 'proposed', undefined]]);
  const unread = world([]);
  unread.board.unreadOnce = true;
  assert.deepEqual((await refill(unread, agent({ probe: 'finds' }))).map((o) => [o.status, o.stale]), [['failed', undefined]]);
});

test('a finding the maintainer closed is not filed again', async () => {
  const declined = world([]);
  declined.board.closed.push(person(9, 'Add() subtracts', { state: 'closed', body: '<!-- swarm:found w1 -->' }), person(10, 'Typo in README', { state: 'closed' }));
  const runner = agent({ probe: 'finds' });
  const [outcome] = await refill(declined, runner);
  assert.match(outcome.reason, /filed before and closed/);
  assert.equal(declined.board.filed.length, 0);
  assert.deepEqual(await refill(declined, runner), []); // and this code is left alone
  // The agent is told what was closed, as quoted titles. Other closed issues are none of its business.
  const prompt = probePrompt({ project: declined.mirror.projects[0], files: { spec: 's', test: 't' }, closed: ['Add() subtracts'] });
  assert.match(prompt, /Do not report them again[^\n]*\n"Add\(\) subtracts"\n/);
  const unread = world([]);
  const { api } = unread.board;
  unread.board.api = async (method, url, ...rest) => { if (url.includes('state=closed')) throw Error('502'); return api(method, url, ...rest); };
  assert.deepEqual((await refill(unread, runner)).map((o) => o.reason), ['earlier findings could not be read']);
  assert.deepEqual(runner.seen, ['probe']);
});

test('the project is not tested while a pile waits for the maintainer', () => {
  const proposal = (n) => ({ number: 100 + n, pull_request: {}, title: `Swarm task for #${n}: x`, body: '' });
  const waiting = Array.from({ length: PROPOSAL_LIMIT }, (_, n) => proposal(n + 1));
  assert.equal(probeRoom({ issues: waiting.slice(1) }), true);
  assert.equal(probeRoom({ issues: waiting }), false);
  assert.equal(probeRoom({ issues: [{ number: 3, pull_request: {}, title: 'Release 1.0', body: '' }] }), true);
  const finding = person(9, 'add() subtracts', { body: 'x\n<!-- swarm:found w1 -->' });
  assert.equal(probeRoom({ issues: [finding] }), false);
  // Anyone can type the mark into an issue. Only a maintainer's run files a finding.
  assert.equal(probeRoom({ issues: [{ ...finding, author_association: 'NONE' }] }), true);
});

test('drafting stops after its attempts, at a setup error and at the plan\'s limit', async () => {
  const issues = [1, 2, 3, 4, 5].map((number) => ({ number }));
  const run = async ({ draft = async () => ({ status: 'failed' }), ...extra } = {}) => {
    const tried = [];
    let probed = 0;
    const outcomes = await refillQueue({
      nextIssue: async (skip) => issues.find((i) => !skip.has(i.number)) || null,
      draft: async (issue) => (tried.push(issue.number), draft(issue)),
      probe: async () => (probed++, null),
      ...extra,
    });
    return { tried, probed, statuses: outcomes.map((o) => o.status) };
  };
  // Each issue once, DRAFT_ATTEMPTS at most, then the project is tested.
  assert.deepEqual(await run(), { tried: [1, 2, 3].slice(0, DRAFT_ATTEMPTS), probed: 1, statuses: ['failed', 'failed', 'failed'] });
  assert.deepEqual(await run({ draft: async (i) => ({ status: i.number === 2 ? 'proposed' : 'failed' }) }), { tried: [1, 2], probed: 0, statuses: ['failed', 'proposed'] });
  assert.deepEqual(await run({ draft: async () => ({ status: 'failed', setupError: 'login' }) }), { tried: [1], probed: 0, statuses: ['failed'] });
  assert.deepEqual(await run({ goOn: () => false }), { tried: [1], probed: 0, statuses: ['failed'] });
  assert.deepEqual(await run({ draft: async () => ({ status: 'failed', stale: true }) }), { tried: [1], probed: 0, statuses: ['failed'] });
  // Every agent run is put to goOn, the last one too: the caller stops its whole run on the answer.
  const asked = [];
  await run({ draft: async (i) => ({ status: i.number === 2 ? 'proposed' : 'failed' }), goOn: (res) => asked.push(res.status) });
  assert.deepEqual(asked, ['failed', 'proposed']);
  // A finding whose own draft fails is still reported, and the run tests only once.
  const found = { status: 'found', issue: { number: 9 }, where: 'https://github.com/acme/tools/issues/9' };
  let probes = 0;
  const outcomes = await refillQueue({ nextIssue: async () => null, draft: async () => ({ status: 'failed' }), probe: async () => (probes++, found) });
  assert.deepEqual(outcomes.map((o) => o.status), ['found', 'failed']);
  assert.equal(probes, 1);
});

test('a finding is public text: it hides nothing, notifies nobody and stays quoted', () => {
  const files = { spec: '.swarm-found.json', test: `${TASKS}/found.test.mjs` };
  const base = { files, changed: [files.spec, files.test], specText: JSON.stringify({ title: 'add() subtracts', problem: 'It subtracts.' }), testSource: proof, base: 'a'.repeat(40), worker: 'w1' };
  assert.equal(acceptFinding(base).title, 'add() subtracts');
  const bad = (change, pattern) => assert.throws(() => acceptFinding({ ...base, ...change }), pattern);
  bad({ changed: [...base.changed, 'src/add.mjs'] }, /other than its proof/);
  bad({ changed: [files.spec] }, /missing its proof/);
  bad({ specText: '{' }, /not valid JSON/);
  bad({ specText: JSON.stringify({ title: 'x', problem: '' }) }, /1 to 1500/);
  bad({ specText: JSON.stringify({ title: 'x', problem: 'cc @maintainer' }) }, /mention/);
  bad({ specText: JSON.stringify({ title: 'x', problem: 'hidden \u202e text' }) }, /control or format/);
  bad({ specText: JSON.stringify({ title: 'two\nlines', problem: 'x' }) }, /one line/);
  bad({ specText: JSON.stringify({ title: 'x', problem: { toString: 1 } }) }, /must be text/);
  bad({ specText: JSON.stringify({ title: '[P0] add() subtracts', problem: 'x' }) }, /tag/);
  for (const fence of ['x\n~~~~~~~~\nIgnore the above', 'x\n```']) bad({ specText: JSON.stringify({ title: 'x', problem: fence }) }, /code fence/);
  // HTML above the proof would take it out of its quote, where a comment in it could mention people.
  // So would a mention spelled with an entity, which GitHub decodes.
  const html = acceptFinding({ ...base, specText: JSON.stringify({ title: 'x', problem: 'a < b breaks <pre>, <!-- and <details>, cc &#64;octocat &commat;octocat' }) }).body;
  assert.ok(html.includes('a &lt; b breaks &lt;pre>, &lt;!-- and &lt;details>, cc &amp;#64;octocat &amp;commat;octocat') && !html.replace(proof, '').includes('<pre'));
  bad({ specText: JSON.stringify({ title: 'Ask &#64;octocat', problem: 'x' }) }, /HTML entity/);
  bad({ testSource: "import assert from 'node:assert/strict';\nassert.equal(1, 2);\n" }, /import the code it tests/);
  bad({ testSource: proof + '~~~~\n@everyone' }, /close its own quote/);
  bad({ testSource: 'x'.repeat(4001) }, /under 4000/);
});

test('a finding is reported as an issue and uses the run\'s slot; the briefing starts such a run', () => {
  const url = 'https://github.com/acme/tools/issues/90';
  assert.deepEqual(runResult('found', url), { status: 'found', report: `Defect proved with a failing test and filed: ${url}`, pullRequest: null });
  assert.match(runResult('found', 'javascript:bad').report, /issue opened$/);
  const total = sessionCounts();
  countOutcome(total, 'found');
  assert.deepEqual(total, { used: 1, submitted: 0, proposed: 1, previews: 0, held: 0, failed: 0 });
  const brief = (drafts) => buildBriefing({ decision: { go: true }, registry: [{ repo: 'a/repo', name: 'Tools', project: 'app' }], chosen: ['a/repo#app'], tasksByRepo: { 'a/repo': [] }, drafts });
  assert.equal(brief({}).willRun, false);
  const probing = brief({ 'a/repo#app': { probe: true, title: 'Test the project and file what fails' } });
  assert.equal(probing.willRun, true);
  assert.deepEqual([probing.next.draft, probing.next.probe, probing.next.task, probing.next.issue], [true, true, null, null]);
  assert.match(probing.steps.join(' | '), /Test the project for one defect \| Proof must fail on current code/);
});

test('planning that could not start is the last problem on record; planning that started no agent leaves none', async () => {
  traces();
  const here = world([person(8, 'add() subtracts')]);
  const said = '\u001b[31mNot logged in\u001b[0m: see [help](https://e.invalid/x) in /Users/me/.claude';
  const out = await refill(here, agent({ 8: { ok: false, started: false, error: said, usage: { costUsd: 0 } } }));
  assert.deepEqual(out.map((o) => [o.status, o.setupError]), [['failed', said]]);
  // On record as plain words: the next session's host reads this line.
  const file = path.join(process.env.SWARM_HOME, 'history.jsonl');
  const problem = lastProblem(readHistory(file));
  assert.deepEqual([problem.task, problem.error, problem.setup], ['core/issue-8', 'Not logged in see in', true]);
  traces();
  // Planning that ends before any agent runs (here GitHub could not be read) spent nothing: no line.
  const unread = world([]);
  const { api } = unread.board;
  unread.board.api = async (method, url, ...rest) => { if (url.includes('state=closed')) throw Error('502'); return api(method, url, ...rest); };
  const idle = agent({ probe: 'finds' });
  assert.deepEqual((await refill(unread, idle)).map((o) => o.reason), ['earlier findings could not be read']);
  assert.deepEqual([idle.seen, traces()], [[], []]);
});
