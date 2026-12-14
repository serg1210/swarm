// Coordination that the host enforces between agents that never talk: reviews that must quote
// what they object to, context cut to the state a task is in, and work routed by model tier.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { generateKeyPairSync } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { signDoc, fingerprint } from '../src/identity.mjs';
import { overlapWarnings } from '../src/lint.mjs';
import { buildPrompt } from '../src/worker.mjs';
import { reviewPrompt, verifiedEvidence, quotable } from '../src/review.mjs';
import { withdrawIfRejected } from '../src/merge.mjs';
import { STATES, payload } from '../src/dispatch.mjs';
import { pickTask, pickWeight, fitsTier, checkTier } from '../src/pick.mjs';

const task = { ref: 'p/t', id: 't', title: 'T', body: 'Handle empty input.', paths: ['src/**'], verify: [] };
const project = () => ({ id: 'p', protect: [], verify: [{ name: 'unit-tests', run: 'node --test' }] });

function repo(manifest, tasks = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-coordination-'));
  fs.mkdirSync(path.join(root, '.swarm/projects/p/tasks'), { recursive: true });
  fs.writeFileSync(path.join(root, '.swarm/projects/p/project.json'), JSON.stringify({ verify: [{ name: 't', run: 'true' }], ...manifest }));
  for (const [id, body] of Object.entries(tasks)) fs.writeFileSync(path.join(root, `.swarm/projects/p/tasks/${id}.md`), `---\ntitle: Task ${id}\npaths: ["src/${id}.mjs"]\n---\n${body}\n`);
  return root;
}
test('each state is shown its own sections and no more', () => {
  assert.throws(() => payload('deploy', {}), /unknown dispatch state: deploy/);
  assert.deepEqual(payload('write', { stuck: 'unit-tests (2x)', rejection: 'r', failure: 'f', diff: 'd' }), { stuck: 'unit-tests (2x)', rejection: 'r' });
  assert.deepEqual(payload('fix', { stuck: 's', rejection: '', failure: 'f' }), { failure: 'f' });
  // A reviewer has no section for the author's summary or another review to arrive in.
  assert.deepEqual(Object.keys(STATES.review), ['diff']);
  const long = payload('fix', { failure: 'x'.repeat(STATES.fix.failure + 5) }).failure;
  assert.equal(long, 'x'.repeat(STATES.fix.failure) + '\n... (truncated)');

  const hints = { failures: { 'unit-tests': 2 }, review: 'line one\nline two' };
  const first = buildPrompt({ project: project(), task, hints });
  assert.match(first, /did not get past: unit-tests \(2x\)/);
  assert.match(first, /> line one\n> line two\n\nEnd of the review note\./);
  assert.doesNotMatch(first, /# Previous attempt/);
  // On a retry the failing output is in front of the agent; other workers' counts add nothing.
  const retry = buildPrompt({ project: project(), task, hints, feedback: 'Verify step "unit-tests" exited 1.' });
  assert.doesNotMatch(retry, /earlier workers got stuck/);
  assert.match(retry, /> line one/);
  assert.match(retry, /# Previous attempt[\s\S]*Verify step "unit-tests" exited 1\./);
  const cut = reviewPrompt({ project: project(), task, diffText: '+' + 'y'.repeat(STATES.review.diff + 100) });
  assert.match(cut, /y\n\.\.\. \(truncated\)\n```/);
  assert.ok(cut.length < STATES.review.diff + 6000);
});

test('only what a review quotes from the change reaches the next worker', () => {
  const source = '+export const first = (items) => items[0];\n+const unused = 1;\nHandle empty input.';
  const review = [
    'The change crashes on an empty list, and I do not like its style.',
    '',
    '## Evidence',
    '- src/first.mjs:1: `export const first = (items) => items[0];` returns undefined for `first([])`, an empty list',
    '- src/first.mjs:9: `return fallback ?? null;` handles the fallback badly, unlike `const unused = 1;`',
    '- The naming is poor throughout.',
    '- task: `Handle   empty input.` is not done',
    '- src/first.mjs:2: `x` is short',
    '',
    '## Scores',
    'correctness: 2',
    'VERDICT: REJECT',
  ].join('\n');
  assert.deepEqual(verifiedEvidence(review, source), [
    '- src/first.mjs:1: `export const first = (items) => items[0];` returns undefined for `first([])`, an empty list',
    '- task: `Handle   empty input.` is not done',
  ]);
  assert.deepEqual(verifiedEvidence('Looks right.\n\n## Evidence\n\n## Scores\ncorrectness: 5\nVERDICT: APPROVE', source), []);
  assert.deepEqual(verifiedEvidence('`const unused = 1;` outside any evidence section\nVERDICT: REJECT', source), []);
  assert.deepEqual(verifiedEvidence(null, source), []);
  // The ways a model writes the heading and the file name still count.
  for (const heading of ['## Evidence:', '**Evidence**', '**Evidence:**', '### evidence']) {
    assert.deepEqual(verifiedEvidence(`Notes.\n\n${heading}\n- \`src/first.mjs\`:2: \`const unused = 1;\` is dead code\n\n**Scores**\ncorrectness: 3\nVERDICT: REJECT`, source), ['- `src/first.mjs`:2: `const unused = 1;` is dead code'], heading);
  }
  assert.equal(verifiedEvidence('## Evidence\n' + Array.from({ length: 20 }, () => '- `const unused = 1;` again').join('\n'), source).length, 8);
  assert.match(reviewPrompt({ project: project(), task, diffText: '+x' }), /## Evidence[\s\S]*Only these lines reach the next worker/);
});

test('a quote may come from a file the review names, as it is at the submitted commit', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-quotable-'));
  const sh = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid' } }).trim();
  try {
    sh('init', '-q', '-b', 'main');
    fs.mkdirSync(path.join(dir, 'src'));
    fs.writeFileSync(path.join(dir, 'src/caller.mjs'), 'const limit = options.maxLen;\n');
    sh('add', '-A');
    sh('commit', '-q', '-m', 'work');
    const work = sh('rev-parse', 'HEAD');
    const review = '## Evidence\n- src/caller.mjs:1: `const limit = options.maxLen;` still reads the old name\n- `src/caller.mjs`:1: `const limit = options.maxLen;` again\n- ../../etc/hosts:1: `localhost` outside\n- -c:1: `core.editor` a flag\n- src/missing.mjs:1: `nothing here at all` no such file';
    const source = await quotable(dir, work, review, ['+renamed: maxLength', 'The task.']);
    assert.match(source, /^\+renamed: maxLength\nThe task\.\nconst limit = options\.maxLen;/);
    assert.doesNotMatch(source, /localhost/);
    assert.equal(verifiedEvidence(review, source).length, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a withdrawn submission carries the checked quotes, or the notes of a review that recorded none', async () => {
  const identity = (handle) => {
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const pub = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
    return { handle, publicKey: pub, privateKey: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'), id: fingerprint(pub) };
  };
  const author = identity('a');
  const reviewer = identity('r');
  const receipt = { work: 'abc', signer: { id: author.id } };
  const reason = async (fields) => {
    let sent;
    const board = {
      reviews: async () => [signDoc({ kind: 'review', work: 'abc', verdict: 'reject', notes: 'I think it is wrong.', ts: '2026-12-14T00:00:00Z', ...fields }, reviewer)],
      withdraw: async (sub, opts) => ((sent = opts.reason), { rejections: 1 }),
    };
    const out = await withdrawIfRejected({ board, identity: reviewer }, { taskRef: 'p/t', id: 1 }, { receipt, project: {} });
    assert.equal(out.withdrawn, true);
    return sent;
  };
  assert.equal(await reason({ evidence: ['- a.mjs:1: `x = 1;` wrong', '- b.mjs:2: `y = 2;` wrong'] }), '- a.mjs:1: `x = 1;` wrong\n- b.mjs:2: `y = 2;` wrong');
  assert.equal(await reason({ evidence: [] }), '', 'an opinion with nothing quoted is not passed on');
  assert.equal(await reason({}), 'I think it is wrong.', 'the automated checks and older reviewers record no evidence');
});

test('a model is offered the work its tier fits', () => {
  const row = (ref, size) => ({ task: { ref, size, project: 'p' }, state: 'open' });
  const rows = [row('s', 'S'), row('m', 'M'), row('l', 'L')];
  const offered = (tier) => rows.filter((r) => fitsTier(r, tier)).map((r) => r.task.ref);
  assert.deepEqual(offered('small'), ['s']);
  assert.deepEqual(offered('standard'), ['s', 'm']);
  assert.deepEqual(offered('frontier'), ['s', 'm', 'l']);
  assert.deepEqual(offered(null), ['s', 'm', 'l']);
  assert.equal(pickTask([row('l', 'L')], { tier: 'small' }), null, 'nothing rather than a task the model is too small for');
  assert.equal(pickTask(rows, { tier: 'small', random: () => 0.99 }).task.ref, 's');
  // Without a tier small tasks weigh most; a frontier model leaves them to the others.
  assert.deepEqual(rows.map((r) => pickWeight(r)), [3, 2, 1]);
  assert.deepEqual(rows.map((r) => pickWeight(r, [], { tier: 'frontier' })), [1, 2, 3]);
  assert.equal(checkTier(undefined), null);
  assert.equal(checkTier('frontier'), 'frontier');
  assert.throws(() => checkTier('huge'), /Unknown tier "huge"\. Use small, standard, frontier\./);
  assert.throws(() => checkTier('constructor'), /Unknown tier/);
});

test('a volunteer declares the tier once, and a name that is not a tier is refused', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-tier-'));
  const swarm = (...args) => spawnSync(process.execPath, [fileURLToPath(new URL('../bin/swarm.mjs', import.meta.url)), ...args], { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1', SWARM_HOME: home } });
  try {
    const bad = swarm('init', '--handle', 't', '--tier', 'huge');
    assert.notEqual(bad.status, 0);
    assert.match(bad.stdout + bad.stderr, /Unknown tier "huge"/);
    assert.equal(swarm('init', '--handle', 't', '--tier', 'small').status, 0);
    assert.equal(JSON.parse(fs.readFileSync(path.join(home, 'config.json'), 'utf8')).tier, 'small');
    const boost = swarm('boost', '--usd', '5', '--tier', 'huge');
    assert.match(boost.stdout + boost.stderr, /Unknown tier "huge"/);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('lint warns when an open task builds on another open task', () => {
  const root = repo({}, { parse: 'Parse the file.', render: 'Render what p/parse produces.', other: 'Unrelated to p/parse-more and to q/parse.' });
  try {
    assert.deepEqual(overlapWarnings(root).map((w) => `${w.file}: ${w.problem}`), ['.swarm/projects/p/tasks/render.md: builds on open task p/parse: mark it blocked until that one merges, or make them one task']);
    fs.mkdirSync(path.join(root, '.swarm/receipts/p/parse'), { recursive: true });
    fs.writeFileSync(path.join(root, '.swarm/receipts/p/parse/w.json'), '{}');
    assert.deepEqual(overlapWarnings(root), [], 'building on finished work is the normal case');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
