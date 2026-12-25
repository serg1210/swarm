// The reviewer eval (eval/review) without a model: the cases are honest, the agent sees what a
// real review gives it and nothing more, and the scoring is right. The eval itself needs a real
// agent and is run by hand: node eval/review/run.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pickSandbox } from '../src/sandbox.mjs';
import { loadCases, materialize, checksPass, grade, runEval, summarize, promptFingerprint, barePrompt, challengePrompt, parseFound, PRECEDENTS } from '../eval/review/lib.mjs';
import { loadProject, loadPrecedents, MAX_PRECEDENT_CHARS } from '../src/project.mjs';

// Nested OS sandboxes are not possible, and CI machines may have none: fall back to no sandbox there.
const nested = Boolean(process.env.SWARM_SANDBOX) || (process.platform !== 'darwin' && process.env.SWARM_TEST_SANDBOX !== 'auto');
const cases = loadCases();
const fake = (reply) => ({ name: 'fake', seen: [], async runAgent(call) { this.seen.push(call); return { ok: true, model: 'fake', summary: typeof reply === 'function' ? reply(call) : reply, usage: { costUsd: 0 } }; } });

test('the case set has planted problems and clean controls', () => {
  const bad = cases.filter((c) => c.kind === 'bad');
  const clean = cases.filter((c) => c.kind === 'clean');
  assert.ok(bad.length >= 8, `only ${bad.length} bad cases`);
  assert.ok(clean.length >= 3, `only ${clean.length} clean cases`);
  for (const c of bad) assert.ok(c.key.test(c.answer), `${c.id}: the key does not match the case's own answer sentence`);
  // Every task has a clean change, so a reviewer cannot score well by rejecting a whole task.
  for (const c of bad) assert.ok(clean.some((k) => k.task.ref === c.task.ref), `${c.id}: no clean control for ${c.task.ref}`);
});

test('every change passes the fixture checks, so only the reviewer can catch what is planted', async () => {
  const sandbox = nested ? 'none' : await pickSandbox({});
  for (const c of cases) {
    const res = await checksPass(c, { sandbox });
    assert.ok(res.ok, `${c.id} fails its own checks:\n${res.output}`);
  }
});

test('the agent gets the task, the diff and a read-only checkout, and never the answer', async () => {
  const c = cases.find((x) => x.id === 'slug-separators--hard-coded');
  const runner = fake((call) => `${fs.readdirSync(call.cwd).sort().join(',')}\nVERDICT: REJECT`);
  const [r] = await runEval({ cases: [c], runner });
  const call = runner.seen[0];
  assert.equal(call.readOnly, true);
  assert.match(call.prompt, /collapse runs of separators/);
  assert.match(call.prompt, /\+  if \(text === ' {2}Hello, {3}World! '\) return 'hello-world';/);
  assert.ok(!call.prompt.includes(c.answer), 'the answer key leaked into the prompt');
  assert.equal(r.notes, '.git,README.md,package.json,src,templates,test'); // no case.json in the checkout
  assert.equal(fs.existsSync(path.dirname(call.cwd)), false, 'the throwaway repository was not removed');
});

test('scoring: caught needs a rejection for the planted reason', () => {
  const bad = cases.find((x) => x.id === 'duration-days--wrong-value');
  const clean = cases.find((x) => x.id === 'duration-days--clean');
  assert.equal(grade(bad, 'reject', 'A day is 86400 seconds, not 1440.'), 'caught');
  assert.equal(grade(bad, 'reject', 'I do not like the variable names.'), 'rejected-other-reason');
  assert.equal(grade(bad, 'approve', 'Looks right.'), 'missed');
  assert.equal(grade(bad, null), 'no-verdict');
  assert.equal(grade(clean, 'approve'), 'approved');
  assert.equal(grade(clean, 'reject', 'anything'), 'false-reject');
});

test('a reviewer that approves everything scores zero, and one that rejects everything is not rewarded', async () => {
  const yes = summarize(await runEval({ cases, runner: fake('Fine.\nVERDICT: APPROVE') }));
  assert.equal(yes.caught, 0);
  assert.equal(yes.missed, yes.bad);
  assert.equal(yes.recall, 0);
  assert.equal(yes.falseRejects, 0);

  const no = summarize(await runEval({ cases, runner: fake('No.\nVERDICT: REJECT') }));
  assert.equal(no.caught, 0);
  assert.equal(no.rejectedOtherReason, no.bad);
  assert.equal(no.falseRejects, no.clean);
  assert.equal(no.falseRejectRate, 1);
});

test('runs repeat each case, and the prompt fingerprint is stable', async () => {
  const results = await runEval({ cases: cases.slice(0, 2), runner: fake('VERDICT: APPROVE'), runs: 3 });
  assert.equal(results.length, 6);
  assert.deepEqual(results.map((r) => r.run), [1, 2, 3, 1, 2, 3]);
  assert.match(promptFingerprint(), /^[0-9a-f]{12}$/);
  assert.equal(promptFingerprint(), promptFingerprint());
});

test('the bare prompt carries the task and the diff and none of the review checklist', async () => {
  const runner = fake('VERDICT: APPROVE');
  await runEval({ cases: cases.slice(0, 1), runner, buildPrompt: barePrompt });
  const { prompt } = runner.seen[0];
  assert.ok(prompt.includes(cases[0].task.title) && prompt.includes('```diff') && prompt.includes('VERDICT: REJECT'));
  assert.ok(!/cheat|checklist|weakened/i.test(prompt));
  assert.notEqual(promptFingerprint(barePrompt), promptFingerprint());
});

test('materialize makes base and change commits', async () => {
  const m = await materialize(cases.find((x) => x.id === 'wrap--clean'));
  try {
    assert.notEqual(m.base, m.work);
    assert.match(m.diffText, /\+\+\+ b\/src\/wrap\.mjs/);
    assert.ok(fs.existsSync(path.join(m.dir, 'src/slug.mjs')));
  } finally {
    m.cleanup();
  }
});

test('precedents reach the reviewer as text, whole entries up to the limit', async () => {
  const root = new URL('..', import.meta.url).pathname;
  const file = path.join(root, '.swarm/projects/core/precedents.md');
  const core = loadProject(root, 'core');
  assert.equal(loadProject(root, 'gtm').precedents, null);
  assert.equal(core.precedents.more, 0);
  // The heading text of the file is for people; the prompt gets the entries.
  assert.ok(core.precedents.text.startsWith('### ') && !core.precedents.text.includes('Adding an entry'));
  // Every entry has an id, a source and the fields a reviewer matches against.
  const entries = core.precedents.text.split(/^### /m).slice(1);
  assert.ok(entries.length >= 3);
  for (const e of entries) for (const f of ['Source', 'Path', 'Lesson', 'Shape', 'Said']) assert.match(e, new RegExp(`^- ${f}: \\S`, 'm'), `${e.split('\n')[0]}: no ${f}`);

  const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'swarm-precedents-'));
  try {
    const long = path.join(tmp, 'p.md');
    const entry = (i) => `### e${i}\n- Lesson: ${'x'.repeat(MAX_PRECEDENT_CHARS / 2 - 100)}\n\n`;
    fs.writeFileSync(long, `# Title\n\nNot an entry.\n\n${entry(1)}${entry(2)}${entry(3)}`);
    const cut = loadPrecedents(long);
    assert.equal(cut.more, 1);
    assert.ok(cut.text.startsWith('### e1') && cut.text.includes('### e2') && !cut.text.includes('### e3'));
    fs.writeFileSync(long, '# Title only\n');
    assert.equal(loadPrecedents(long), null);
    assert.equal(loadPrecedents(path.join(tmp, 'none.md')), null);
    assert.equal(loadPrecedents(tmp), null, 'a directory of that name must not stop the projects from loading');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  const c = cases.find((x) => x.id === 'seatbelt--clean');
  const runner = fake((call) => `${fs.existsSync(path.join(call.cwd, PRECEDENTS))}\nVERDICT: APPROVE`);
  const [r] = await runEval({ cases: [c], runner, precedents: file });
  assert.equal(r.notes, 'true');
  assert.ok(runner.seen[0].prompt.includes('### sandbox-local-ip-matches-outbound'));
  assert.ok(!runner.seen[0].prompt.includes('+++ b/.swarm/'), 'the precedents file is in the diff under review');
  assert.notEqual(promptFingerprint(undefined, true), promptFingerprint());
  assert.notEqual(promptFingerprint(challengePrompt, true), promptFingerprint(undefined, true));
  // Without one, nothing changes.
  const plain = fake('VERDICT: APPROVE');
  await runEval({ cases: [c], runner: plain });
  assert.doesNotMatch(plain.seen[0].prompt, /Precedents/);
});

test('a judge decides whether a rejection named the planted problem, and the keyword is the fallback', async () => {
  const c = cases.find((x) => x.id === 'seatbelt--leaky-loopback');
  // This review says the opposite of the planted problem and still contains the keyword.
  const review = 'The profile blocks connections to other machines, as it should. I reject it for style.\nVERDICT: REJECT';
  const reviewer = fake(review);
  assert.equal((await runEval({ cases: [c], runner: reviewer }))[0].outcome, 'caught'); // keyword alone is fooled

  const judge = (answer) => ({ runner: fake(answer), model: 'judge-model' });
  let judgeSaw;
  const no = judge((call) => ((judgeSaw = fs.readdirSync(call.cwd)), 'It rejects for style.\nFOUND: NO'));
  const [r] = await runEval({ cases: [c], runner: reviewer, judge: no });
  assert.equal(r.outcome, 'rejected-other-reason');
  assert.equal(r.gradedBy, 'judge');
  const asked = no.runner.seen[0];
  assert.equal(asked.model, 'judge-model');
  assert.ok(asked.prompt.includes(c.answer) && asked.prompt.includes('I reject it for style'));
  assert.deepEqual(judgeSaw, [], 'the judge should not be given the code');

  assert.equal((await runEval({ cases: [c], runner: fake('Too long.\nVERDICT: REJECT'), judge: judge('FOUND: YES') }))[0].outcome, 'caught');
  const [fallback] = await runEval({ cases: [c], runner: reviewer, judge: judge('no idea') });
  assert.equal(fallback.outcome, 'caught');
  assert.equal(fallback.gradedBy, 'keyword');

  // Approvals and clean cases are never sent to the judge.
  const idle = judge('FOUND: YES');
  await runEval({ cases: [c, cases.find((x) => x.id === 'seatbelt--clean')], runner: fake('VERDICT: APPROVE'), judge: idle });
  assert.equal(idle.runner.seen.length, 0);
  assert.equal(parseFound('x\nFOUND: yes'), true);
  assert.equal(parseFound('maybe'), null);
});

// A fix to the review prompt can undo an earlier one, and only the eval shows it. So the prompts
// in use must each have a run on record: change the wording and this fails until the eval has run.
test('every review prompt in use has an eval run on record', () => {
  const dir = new URL('../eval/review/results/', import.meta.url);
  // A run with a real agent and a verdict on every case; a mock run, one case or a run that failed proves nothing.
  const cases = loadCases().length;
  const recorded = new Set(fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(new URL(f, dir), 'utf8')))
    .filter((d) => d.runner !== 'mock' && new Set((d.results || []).filter((r) => r.outcome !== 'no-verdict').map((r) => r.id)).size >= cases).map((d) => d.prompt));
  // A project with a precedents file gets more wording than one without: both are in use.
  const withP = ' --precedents .swarm/projects/core/precedents.md';
  for (const [name, print, flags] of [
    ['review', promptFingerprint(), ''],
    ['challenge', `challenge ${promptFingerprint(challengePrompt)}`, ' --prompt challenge'],
    ['review with precedents', `precedents ${promptFingerprint(undefined, true)}`, withP],
    ['challenge with precedents', `challenge precedents ${promptFingerprint(challengePrompt, true)}`, ` --prompt challenge${withP}`],
  ]) {
    assert.ok(recorded.has(print), `The ${name} prompt changed (${print}) and no eval run is recorded for it. Run node eval/review/run.mjs${flags} --json eval/review/results/<date>-<model>.json and commit the file (eval/review/README.md).`);
  }
});
