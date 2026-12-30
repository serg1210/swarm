// The empty-queue step of a run, with real git, real checks, a scripted agent and a fake GitHub.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-next-step-'));
process.env.SWARM_HOME = path.join(home, 'swarm');
test.after(() => fs.rmSync(home, { recursive: true, force: true }));
const cli = await import('../../../../src/cli.mjs');
/** cli.mayPlanStep, or a failed assertion while it is not there yet. */
const mayPlanStep = (...args) => {
  assert.equal(typeof cli.mayPlanStep, 'function', 'src/cli.mjs must export mayPlanStep');
  return cli.mayPlanStep(...args);
};
const { loadProject } = await import('../../../../src/project.mjs');
const { runResult } = await import('../../../../src/run-result.mjs');
const { buildBriefing } = await import('../../../../src/briefing.mjs');
const { signDoc, fingerprint } = await import('../../../../src/identity.mjs');
const { receiptPath } = await import('../../../../src/project.mjs');

// Only a receipt signed by its worker, at its own path, finishes a task.
const keys = generateKeyPairSync('ed25519');
const publicKey = keys.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
const receipt = signDoc({ kind: 'receipt', project: 'city', task: 'map' }, { handle: 'w', id: fingerprint(publicKey), publicKey, privateKey: keys.privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64') });

const TASKS = '.swarm/projects/city/tasks';
const target = { repo: 'acme/city', project: 'city' };
const vision = 'Anyone can explore a city that volunteers built.';
const manifest = {
  name: 'Open City', vision, verify: [{ name: 'unit', run: 'true' }],
  milestones: [{ id: 'one', title: 'v1 Map', benefit: 'Find your way', tasks: ['map'] }, { id: 'two', title: 'v2 Streets', benefit: 'Walk down a lit street', tasks: ['lamps'] }],
};
// Nothing in src/ yet: the check loads a file that does not exist and must still fail on an assertion.
const check = "import test from 'node:test';\nimport assert from 'node:assert/strict';\nconst { greet } = await import('../../../../src/greet.mjs').catch(() => ({}));\ntest('a visitor is greeted', () => assert.equal(greet?.('Ann'), 'Hello Ann'));\n";
const passes = "import test from 'node:test';\nimport * as fs from 'node:fs';\nawait import('../../../../src/none.mjs').catch(() => ({}));\ntest('x', () => fs.existsSync('.'));\n";
const spec = { title: 'Greet a visitor', outcome: 'A visitor is greeted by name', goal: 'Add greet().', acceptance: ['greet("Ann") is Hello Ann'], paths: ['src/greet.mjs'] };

let worlds = 0;
function world({ project = manifest, canPush = true, issues = [] } = {}) {
  const src = fs.mkdtempSync(path.join(home, 'src-'));
  const put = (file, text) => { fs.mkdirSync(path.dirname(path.join(src, file)), { recursive: true }); fs.writeFileSync(path.join(src, file), text); };
  const git = (...args) => spawnSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...args], { cwd: src, encoding: 'utf8' });
  put('README', `world ${worlds++}\n`);
  put('.swarm/projects/city/project.json', JSON.stringify(project));
  put(`${TASKS}/map.md`, '---\ntitle: Draw the map\noutcome: The city has a map\n---\nDone.\n');
  put(`${TASKS}/lamps.md`, '---\ntitle: Light the lamps\nstatus: blocked\n---\nLater.\n');
  put(receiptPath('city', 'map', receipt.signer.id), JSON.stringify(receipt));
  git('init', '-q', '-b', 'main'); git('add', '-A');
  assert.equal(git('commit', '-qm', 'base').status, 0);
  const mirror = { dir: src, branch: 'main', projects: [loadProject(src, 'city')], base: git('rev-parse', 'HEAD').stdout.trim() };
  const board = {
    repo: 'acme/city', repoPath: 'repos/acme/city', issues: [...issues], filed: [], proposed: [], canPush: async () => canPush,
    proposeTask: async ({ task }) => (board.proposed.push(task), { id: 50, where: 'https://github.com/acme/city/pull/50' }),
    async api(method, url, body) {
      if (method === 'POST' && url.endsWith('/issues')) {
        const number = 90 + board.filed.length;
        const issue = { number, id: 1000 + number, state: 'open', locked: false, assignees: [], labels: [], author_association: 'OWNER', ...body, html_url: `https://github.com/acme/city/issues/${number}` };
        board.filed.push(issue); board.issues.push(issue);
        return issue;
      }
      if (url.includes('/issues?state=closed')) return [{ number: 3, title: 'Add a shop', author_association: 'OWNER', body: '<!-- swarm:found w1 -->' }];
      if (url.includes('/issues?')) return board.issues;
      if (url.includes('/pulls?')) return [];
      if (url.endsWith('/commits/main')) return { sha: board.head ?? mirror.base };
      throw Error('Unexpected URL ' + url);
    },
  };
  return { repo: { slug: path.basename(src), url: src }, mirror, board, identity: { id: 'w1' }, config: {} };
}

/** `plan`: what the agent does when testing ('probe') and planning ('step'); it always drafts from an issue. */
function agent(plan = {}) {
  const seen = [], prompts = {};
  return { seen, prompts, name: 'fake', runAgent: async ({ cwd, prompt }) => {
    const write = (file, text) => { fs.mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true }); fs.writeFileSync(path.join(cwd, file), text); };
    const number = /GitHub issue #(\d+)/.exec(prompt)?.[1];
    const kind = number ? 'draft' : /^You are testing/.test(prompt) ? 'probe' : 'step';
    seen.push(kind); prompts[kind] = prompt;
    const act = number ? 'writes' : plan[kind];
    if (typeof act === 'object') return act;
    if (number) { write(`${TASKS}/issue-${number}.test.mjs`, check); write('.swarm-issue-task.json', JSON.stringify(spec)); }
    else if (act) { write(`${TASKS}/found.test.mjs`, act === 'passes' ? passes : check); write('.swarm-found.json', JSON.stringify({ title: 'Greet a visitor', problem: 'Nobody is greeted. Add greet() in src/greet.mjs.' })); }
    return { ok: true, usage: { costUsd: 0.1 } };
  } };
}
const refill = (here, runner, goOn) => cli.planFromIssues(here, runner, target, { 'unsafe-no-sandbox': true, 'budget-usd': 1, 'timeout-minutes': 1 }, goOn);

test('a project with only a vision gets a task in the same run', async () => {
  const here = world();
  const runner = agent({ step: 'writes' });
  const outcomes = await refill(here, runner);
  assert.deepEqual(runner.seen, ['probe', 'step', 'draft'], 'testing found nothing, so the run must plan a step');
  assert.deepEqual(outcomes.map((o) => o.status), ['failed', 'found', 'proposed']);
  assert.equal(outcomes[1].step, true);
  assert.deepEqual(here.board.proposed.map((t) => t.ref), ['city/issue-90']);
  for (const part of [vision, 'v2 Streets', 'Walk down a lit street', 'The city has a map', 'Light the lamps', 'Add a shop']) assert.ok(runner.prompts.step.includes(part), part);
  assert.ok(!runner.prompts.step.includes('Find your way'), 'the finished milestone is not the goal');
  const [issue] = here.board.filed;
  assert.equal(issue.title, 'Greet a visitor');
  assert.ok(issue.body.includes(check.trimEnd()));
  assert.match(issue.body, /next step/i);
  assert.doesNotMatch(issue.body, /defect|Swarm found this/i);
  assert.match(issue.body, /<!-- swarm:found w1 -->$/);
  // Its own open suggestion stops the next one: one step at a time.
  assert.equal(await mayPlanStep(here, target), false);
});

test('a step nobody could prove costs one agent run a week, and has its own hold', async () => {
  const here = world();
  const runner = agent({ step: 'passes' });
  assert.equal(await mayPlanStep(here, target), true);
  assert.deepEqual((await refill(here, runner)).map((o) => o.status), ['failed', 'failed']);
  assert.equal(here.board.filed.length, 0);
  assert.equal(await mayPlanStep(here, target), false);
  assert.deepEqual(await refill(here, runner), []);
  assert.deepEqual(runner.seen, ['probe', 'step']);
});

test('code that was already tested goes straight to planning', async () => {
  const here = world();
  await refill(here, agent({ step: { ok: false, started: true, error: 'runtime' } })); // the test left a hold, the step did not
  assert.equal(await cli.mayProbe(here, target), false);
  const runner = agent({ step: 'writes' });
  assert.deepEqual((await refill(here, runner)).map((o) => o.status), ['found', 'proposed']);
  assert.deepEqual(runner.seen, ['step', 'draft']);
});

test('no step without a vision, for a volunteer, on an unread board, or after a defect', async () => {
  for (const here of [world({ project: { ...manifest, vision: ' ' } }), world({ canPush: false })]) {
    const runner = agent({ step: 'writes' });
    await refill(here, runner);
    assert.ok(!runner.seen.includes('step'));
    assert.equal(await mayPlanStep(here, target), false);
    assert.equal(here.board.filed.length, 0);
  }
  const offline = world();
  offline.board.api = async () => { throw Error('offline'); };
  assert.deepEqual(await refill(offline, agent({ step: 'writes' })), []);
  const defect = agent({ probe: 'writes', step: 'writes' });
  const broken = world();
  assert.deepEqual((await refill(broken, defect)).map((o) => o.status), ['found', 'proposed']);
  assert.deepEqual(defect.seen, ['probe', 'draft']);
  assert.match(broken.board.filed[0].body, /Swarm found this/);
});

test('nothing more is spent after a setup error, a moved base or the quota limit', async () => {
  const setup = agent({ probe: { ok: false, started: false, error: 'login' }, step: 'writes' });
  await refill(world(), setup);
  assert.deepEqual(setup.seen, ['probe']);
  const limit = agent({ step: 'writes' });
  await refill(world(), limit, () => false);
  assert.deepEqual(limit.seen, ['probe']);
  const here = world();
  const moved = agent({ probe: 'writes', step: 'writes' });
  here.board.head = 'f'.repeat(40);
  await refill(here, moved);
  assert.deepEqual(moved.seen, ['probe']);
});

test('the report and the briefing name a step, not a defect', () => {
  const url = 'https://github.com/acme/city/issues/90';
  assert.equal(runResult('found', url, { step: true }).report, `Next step toward the vision filed: ${url}`);
  assert.equal(runResult('found', url).report, `Defect proved with a failing test and filed: ${url}`);
  const brief = (draft) => buildBriefing({ decision: { go: true }, registry: [{ ...target, name: 'City' }], chosen: ['acme/city#city'], tasksByRepo: { 'acme/city': [] }, drafts: { 'acme/city#city': draft } });
  const step = brief({ probe: true, step: true, title: 'Plan one step toward the vision' });
  assert.equal(step.willRun, true);
  assert.equal(step.next.step, true);
  assert.ok(step.steps.includes('Plan one step toward the vision'));
  assert.ok(!step.steps.includes('Test the project for one defect'));
  assert.ok(brief({ probe: true, title: 'Test' }).steps.includes('Test the project for one defect'));
});
