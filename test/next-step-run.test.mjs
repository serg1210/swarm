// The last thing an empty-queue run may do: plan one step toward the vision. It spends quota and files
// a public issue, so most of this is about when it must not start. Real git and checks, a scripted
// agent, a fake GitHub; nothing leaves this machine.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-step-run-')));
process.env.SWARM_HOME = path.join(home, 'swarm');
test.after(() => fs.rmSync(home, { recursive: true, force: true }));
const { planFromIssues, mayProbe, mayPlanStep } = await import('../src/cli.mjs');
const { PROPOSAL_LIMIT } = await import('../src/issue-tasks.mjs');
const { nextStepPrompt } = await import('../src/next-step.mjs');
const { loadProject } = await import('../src/project.mjs');
const { jobProgress } = await import('../src/briefing.mjs');
const { finish, signedReceipt, storeReceipt, worker } = await import('./receipt-fixture.mjs');

const TASKS = '.swarm/projects/city/tasks';
const target = { repo: 'acme/city', project: 'city' };
const manifest = {
  name: 'City', vision: 'Anyone can explore a city.', verify: [{ name: 'unit', run: 'true' }],
  milestones: [{ id: 'one', title: 'v1 Map', tasks: ['map', 'atlas'] }, { id: 'two', title: 'v2 Streets', benefit: 'Walk down a lit street', tasks: ['lamps'] }],
};
const proof = "import test from 'node:test';\nimport assert from 'node:assert/strict';\nconst { greet } = await import('../../../../src/greet.mjs').catch(() => ({}));\ntest('greets', () => assert.equal(greet?.('Ann'), 'Hello Ann'));\n";
const found = { title: 'Greet a visitor', problem: 'Nobody is greeted. Add greet() in src/greet.mjs.' };
const spec = { title: 'Greet a visitor', outcome: 'A visitor is greeted', goal: 'Add greet().', acceptance: ['It greets'], paths: ['src/greet.mjs'] };
const MARK = '<!-- swarm:found w2 -->';
const row = (number, title, extra = {}) => ({ number, id: 1000 + number, state: 'open', locked: false, assignees: [], labels: [], author_association: 'OWNER', title, body: '', html_url: `https://github.com/acme/city/issues/${number}`, ...extra });

const put = (root, file, text) => { fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true }); fs.writeFileSync(path.join(root, file), text); };
const git = (cwd, ...args) => {
  const res = spawnSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...args], { cwd, encoding: 'utf8' });
  assert.equal(res.status, 0, `${args.join(' ')}: ${res.stderr}`);
  return res.stdout.trim();
};

let worlds = 0;
function seed(project = manifest) {
  const src = fs.mkdtempSync(path.join(home, 'src-'));
  put(src, 'README', `world ${worlds++}\n`); // its own base commit, so its own holds
  put(src, '.swarm/projects/city/project.json', JSON.stringify(project));
  for (const [id, title] of [['atlas', 'Bind the atlas'], ['map', 'Draw the map'], ['lamps', 'Light the lamps']]) put(src, `${TASKS}/${id}.md`, `---\ntitle: ${title}\n${id === 'lamps' ? 'status: blocked\n' : ''}---\nText.\n`);
  // The map merged first, although the atlas comes first by name.
  storeReceipt(src, signedReceipt(worker(), 'city', 'map', { ts: '2026-12-01T10:00:00.000Z' }));
  finish(src, 'city', 'atlas');
  git(src, 'init', '-q', '-b', 'main');
  git(src, 'add', '-A');
  git(src, 'commit', '-qm', 'base');
  return src;
}

function world({ project, canPush = true, issues = [] } = {}) {
  const src = seed(project);
  const mirror = { dir: src, branch: 'main', projects: [loadProject(src, 'city')], base: git(src, 'rev-parse', 'HEAD') };
  const board = {
    repo: 'acme/city', repoPath: 'repos/acme/city', issues, closed: [], filed: [],
    canPush: async () => canPush,
    proposeTask: async () => ({ id: 50, where: 'https://github.com/acme/city/pull/50' }),
    async api(method, url, body) {
      if (method === 'POST') {
        if (board.refuses) throw Error('503');
        const issue = row(90, body.title, { body: body.body });
        board.filed.push(issue);
        board.issues.push(issue);
        return issue;
      }
      if (url.includes('/issues?state=closed')) return board.closed;
      if (url.includes('/issues?')) { if (board.unreadOnce) throw Error((board.unreadOnce = false, 'offline')); return board.issues; }
      if (url.includes('/pulls?')) return [];
      if (url.endsWith('/commits/main')) return { sha: board.head ?? mirror.base };
      throw Error('Unexpected URL ' + url);
    },
  };
  return { repo: { slug: path.basename(src), url: src }, mirror, board, identity: { id: 'w1' }, config: {} };
}

/** An agent that finds and drafts nothing unless `plan` says 'writes', gives its result, or is a function to run first. */
function agent(plan = {}) {
  const seen = [], prompts = {};
  return { seen, prompts, name: 'fake', runAgent: async ({ cwd, prompt }) => {
    const kind = /GitHub issue #/.test(prompt) ? 'draft' : /^You are testing/.test(prompt) ? 'probe' : 'step';
    seen.push(kind);
    prompts[kind] = prompt;
    const act = plan[kind];
    if (typeof act === 'object') return act;
    if (typeof act === 'function') act();
    if (act && kind === 'draft') { put(cwd, `${TASKS}/issue-90.test.mjs`, proof); put(cwd, '.swarm-issue-task.json', JSON.stringify(spec)); }
    else if (act === 'writes' || (act && kind === 'step')) { put(cwd, `${TASKS}/found.test.mjs`, proof); put(cwd, '.swarm-found.json', JSON.stringify(found)); }
    return { ok: true, usage: { costUsd: 0.1 } };
  } };
}
const refill = (here, runner, goOn) => planFromIssues(here, runner, target, { 'unsafe-no-sandbox': true, 'budget-usd': 1, 'timeout-minutes': 1 }, goOn);

test('a git board, with no issues to plan from, ends the empty-queue step quietly instead of failing the run', async () => {
  const here = world();
  // As GitBoard is: no GitHub repository and no proposeTask.
  delete here.board.repo;
  delete here.board.proposeTask;
  const runner = agent({ step: 'writes', probe: 'writes' });
  assert.deepEqual(await refill(here, runner), []);
  assert.deepEqual(runner.seen, []);
});

test('the agent gets the finished work newest last, the open work, the current milestone and what was closed', async () => {
  const here = world();
  here.board.closed.push(row(3, 'Add a shop', { state: 'closed', body: MARK }), row(4, 'A typo', { state: 'closed' }));
  const runner = agent({ step: 'writes', draft: 'writes' });
  assert.deepEqual((await refill(here, runner)).map((o) => [o.status, o.step]), [['failed', undefined], ['found', true], ['proposed', undefined]]);
  const lines = runner.prompts.step.split('\n');
  const at = (line) => (assert.ok(lines.includes(line), line), lines.indexOf(line));
  assert.ok(at('Merged: Draw the map') < at('Merged: Bind the atlas'));
  for (const line of ['Open: Light the lamps', 'Milestone: v2 Streets', 'Milestone benefit: Walk down a lit street', 'Turned down: Add a shop']) at(line);
  assert.doesNotMatch(runner.prompts.step, /v1 Map|A typo/);
  assert.match(here.board.filed[0].body, /^Swarm suggests this as the next step toward the project's vision/);
  assert.doesNotMatch(here.board.filed[0].body, /defect/i);
  assert.ok(here.board.filed[0].body.endsWith('<!-- swarm:found w1 -->'));
});

test('no step starts where one may not be planned at all', async () => {
  const waiting = Array.from({ length: PROPOSAL_LIMIT }, (_, n) => row(100 + n, `Swarm task for #${n + 1}: x`, { pull_request: {} }));
  const { vision, ...plain } = manifest;
  const cases = {
    'no vision': { project: plain },
    'a blank vision': { project: { ...manifest, vision: ' \n' } },
    'an invisible vision': { project: { ...manifest, vision: '\u200b' } },
    'a volunteer': { canPush: false },
    'an open finding': { issues: [row(9, 'Greet a visitor', { body: MARK, assignees: [{}] })] },
    'five drafts waiting': { issues: waiting },
  };
  for (const [name, options] of Object.entries(cases)) {
    const here = world(options);
    const runner = agent({ step: 'writes' });
    assert.equal(await mayPlanStep(here, target), false, name);
    await refill(here, runner);
    assert.ok(!runner.seen.includes('step'), name);
    assert.equal(here.board.filed.length, 0, name);
  }
  assert.equal(await mayPlanStep(world(), target), true); // the same world without any of these
});

test('no step starts when the test for a defect did not end in "nothing found"', async () => {
  const cases = {
    'a setup error': [{ ok: false, started: false, error: 'login' }],
    'an agent that broke off': [{ ok: false, started: true, error: 'runtime' }],
    'the quota limit': [undefined, () => {}, () => false],
    'a base that moved while a defect was proved': ['writes', (here) => { here.board.head = 'f'.repeat(40); }],
    'a base that moved while nothing was found': [undefined, (here) => { here.board.head = 'f'.repeat(40); }],
    'a proved defect GitHub did not take': ['writes', (here) => { here.board.refuses = true; }],
    'a filed defect whose draft failed': ['writes'],
  };
  for (const [name, [probe, prepare, goOn]] of Object.entries(cases)) {
    const here = world();
    prepare?.(here);
    const runner = agent({ probe, step: 'writes' });
    await refill(here, runner, goOn);
    assert.equal(runner.seen[0], 'probe', name);
    assert.ok(!runner.seen.includes('step'), name);
    assert.equal(here.board.filed.length, name.startsWith('a filed') ? 1 : 0, name);
  }
});

test('one failed read of the board stops the step too, on code that was already tested', async () => {
  const here = world();
  await refill(here, agent({ step: { ok: false, started: true, error: 'runtime' } }));
  assert.deepEqual([await mayProbe(here, target), await mayPlanStep(here, target)], [false, true]);
  here.board.unreadOnce = true;
  const runner = agent({ step: 'writes' });
  assert.deepEqual(await refill(here, runner), []);
  assert.deepEqual(runner.seen, []);
});

test('the hold is for a finished agent without a step, lasts 7 days and ends when the code changes', async () => {
  const holds = path.join(process.env.SWARM_HOME, 'draft-holds');
  const here = world();
  // What was closed is refused under the same title, and that answer is held like any other.
  here.board.closed.push(row(3, 'greet a visitor', { state: 'closed', body: MARK }));
  const first = await refill(here, agent({ step: 'writes' }));
  assert.match(first[1].reason, /filed before and closed \(no step is planned for this code again for 7 days\)/);
  assert.deepEqual([await mayPlanStep(here, target), here.board.filed.length], [false, 0]);
  const age = (days) => { for (const f of fs.readdirSync(holds)) fs.utimesSync(path.join(holds, f), new Date(), new Date(Date.now() - days * 86_400_000)); };
  age(6.9);
  assert.deepEqual(await refill(here, agent({ step: 'writes' })), []);
  assert.equal(await mayPlanStep({ ...here, mirror: { ...here.mirror, base: 'e'.repeat(40) } }, target), true);
  age(7.1);
  assert.equal(await mayPlanStep(here, target), true);
});

test('a filed step is the only one for this code, also when a maintainer closes it, and its own task is still drafted', async () => {
  const here = world();
  // The step is filed and the drafting agent breaks off: a later run on the same code drafts its task.
  const first = agent({ step: 'writes', draft: { ok: false, started: true, error: 'runtime' } });
  assert.deepEqual((await refill(here, first)).map((o) => o.status), ['failed', 'found', 'failed']);
  const later = agent({ step: 'writes', draft: 'writes' });
  assert.deepEqual((await refill(here, later)).map((o) => [o.issue, o.status]), [[90, 'proposed']]);
  assert.deepEqual(later.seen, ['draft']);
  // Turned down: the same code gets no other step, under any title.
  here.board.closed.push({ ...here.board.issues.pop(), state: 'closed' });
  const again = agent({ step: 'writes' });
  assert.deepEqual(await refill(here, again), []);
  assert.deepEqual([again.seen, here.board.filed.length, await mayPlanStep(here, target)], [[], 1, false]);
  // A merged change ends the hold.
  assert.equal(await mayPlanStep({ ...here, mirror: { ...here.mirror, base: 'e'.repeat(40) } }, target), true);
});

test('a vision that is not text is no vision', async () => {
  for (const vision of [{ text: 'Anyone can explore a city.' }, ['Explore'], 7, true]) {
    const here = world({ project: { ...manifest, vision } });
    assert.equal(await mayPlanStep(here, target), false, JSON.stringify(vision));
    assert.equal(nextStepPrompt({ project: { name: 'City', vision }, files: {} }), null);
  }
  const here = world({ project: { ...manifest, vision: { text: 'x' } } });
  const runner = agent({ step: 'writes' });
  await refill(here, runner);
  assert.deepEqual([runner.seen, here.board.filed.length], [['probe'], 0]);
});

test('a finding filed while the step was planned keeps the step from being filed', async () => {
  const here = world();
  const runner = agent({ step: () => here.board.issues.push(row(9, 'Other', { body: MARK })) });
  const outcomes = await refill(here, runner);
  assert.match(outcomes.at(-1).reason, /another finding was filed meanwhile/);
  assert.equal(here.board.filed.length, 0);
});

test('the progress view follows the step and its draft', () => {
  const PLAN = '› No open task and no issue to draft from: planning one step toward the vision';
  const PROOF = '› Checking that the proof fails on the code as it is';
  const FILED = '✓ Next step toward the vision filed → https://github.com/acme/city/issues/90';
  const DRAFT = '› No open task: drafting one from issue #90: Greet a visitor';
  const before = ['› No open task and no issue to draft from: testing the project for one defect it can prove', '✗ Nothing filed: the agent found no defect it could prove'];
  const at = (...lines) => jobProgress([...before, ...lines].join('\n'));
  assert.deepEqual(at(PLAN), { step: 3, now: 'Planning a step toward the vision', done: false });
  assert.deepEqual(at(PLAN, PROOF), { step: 4, now: 'Running the proof on current code', done: false });
  assert.deepEqual(at(PLAN, PROOF, FILED), { step: 5, now: 'Step filed, drafting its task next', done: false });
  assert.deepEqual(at(PLAN, PROOF, FILED, DRAFT), { step: 5, now: 'Drafting a task from issue #90', done: false });
});

test('a real run reports the step and the briefing announces it', () => {
  const root = path.join(home, 'real');
  const remote = path.join(root, 'github/acme/city.git');
  fs.mkdirSync(path.dirname(remote), { recursive: true });
  git(root, 'clone', '-q', '--bare', seed(), remote);
  // github.com is a folder here, and `gh` a script that keeps the issues in a file.
  put(root, 'gitconfig', `[url "${path.join(root, 'github')}/"]\n\tinsteadOf = https://github.com/\n[user]\n\tname = t\n\temail = t@example.invalid\n`);
  put(root, 'bin/gh', `#!${process.execPath}
const fs = require('node:fs'), { execFileSync } = require('node:child_process');
const db = ${JSON.stringify(path.join(root, 'issues.json'))};
const issues = fs.existsSync(db) ? JSON.parse(fs.readFileSync(db, 'utf8')) : [];
const [cmd, ...args] = process.argv.slice(2);
if (cmd !== 'api') process.exit(0);
const method = args.includes('-X') ? args[args.indexOf('-X') + 1] : 'GET';
const url = args.find((a) => /^(user|repos\\/)/.test(a)) || '';
const say = (value) => { process.stdout.write(JSON.stringify(value)); process.exit(0); };
if (url === 'user') say({ login: 't' });
if (!url.startsWith('repos/acme/city')) { process.stderr.write('HTTP 404'); process.exit(1); }
if (method === 'POST' && url.endsWith('/issues')) {
  const issue = { number: 90, id: 1090, state: 'open', locked: false, assignees: [], labels: [], comments: 0, author_association: 'OWNER', user: { login: 't' }, html_url: 'https://github.com/acme/city/issues/90', ...JSON.parse(fs.readFileSync(0, 'utf8')) };
  fs.writeFileSync(db, JSON.stringify([...issues, issue]));
  say(issue);
}
if (method !== 'GET') { process.stderr.write('HTTP 403'); process.exit(1); }
if (url === 'repos/acme/city') say({ permissions: { push: true } });
if (url.includes('/commits/main')) say({ sha: execFileSync('git', ['--git-dir', ${JSON.stringify(remote)}, 'rev-parse', 'main'], { encoding: 'utf8' }).trim() });
say(url.includes('/issues?') && !url.includes('state=closed') ? issues : []);
`);
  fs.chmodSync(path.join(root, 'bin/gh'), 0o755);
  put(root, 'agent.mjs', `import fs from 'node:fs';
if (process.env.SWARM_PROMPT.startsWith('You are planning')) {
  if (process.env.STEP !== 'writes') process.exit(1);
  fs.mkdirSync(${JSON.stringify(TASKS)}, { recursive: true });
  fs.writeFileSync(${JSON.stringify(`${TASKS}/found.test.mjs`)}, ${JSON.stringify(proof)});
  fs.writeFileSync('.swarm-found.json', ${JSON.stringify(JSON.stringify(found))});
}
`);
  const swarm = (args, env = {}) => {
    const { CLAUDE_CODE_REMOTE, SWARM_FORK, SWARM_LANE, SWARM_MCP_JOB, SWARM_IDENTITY, ...base } = process.env;
    const res = spawnSync(process.execPath, [fileURLToPath(new URL('../bin/swarm.mjs', import.meta.url)), ...args, '--repo', 'acme/city', '--json'], {
      encoding: 'utf8', timeout: 300_000,
      env: { ...base, NO_COLOR: '1', PATH: `${path.join(root, 'bin')}:${process.env.PATH}`, GIT_CONFIG_GLOBAL: path.join(root, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1', SWARM_HOME: path.join(root, 'home'), SWARM_HANDLE: 't', SWARM_MOCK_CMD: `"${process.execPath}" "${path.join(root, 'agent.mjs')}"`, ...env },
    });
    assert.equal(res.status, 0, res.stderr);
    return JSON.parse(res.stdout);
  };
  const run = ['run', '--runner', 'mock', '--unsafe-no-sandbox'];
  const { next } = swarm(['brief', '--no-quota']);
  assert.deepEqual([next.probe, next.step], [true, undefined]); // untested code: the test for a defect comes first
  assert.equal(swarm(run).outcomes.length, 2); // it finds nothing, and the planning agent breaks off
  const brief = swarm(['brief', '--no-quota']);
  assert.deepEqual([brief.willRun, brief.next.probe, brief.next.step], [true, true, true]);
  assert.ok(brief.steps.includes('Plan one step toward the vision'));
  const out = swarm(run, { STEP: 'writes' });
  assert.equal(out.report, 'Next step toward the vision filed: https://github.com/acme/city/issues/90');
});
