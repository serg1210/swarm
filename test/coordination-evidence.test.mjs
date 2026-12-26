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
import { buildPrompt, openTasks } from '../src/worker.mjs';
import { loadProjects } from '../src/project.mjs';
import { reviewPrompt, verifiedEvidence, quotable } from '../src/review.mjs';
import { withdrawIfRejected } from '../src/merge.mjs';
import { STATES, NEXT, payload, next } from '../src/dispatch.mjs';
import { resolveClaims } from '../src/board/github.mjs';
import { requiredQuorum, reviewableLines } from '../src/quorum.mjs';
import { lintRepo } from '../src/lint.mjs';
import { diffSummary, checkPolicy } from '../src/verify.mjs';
import { pickTask, pickWeight, fitsTier, checkTier } from '../src/pick.mjs';
import { setLogSink } from '../src/util.mjs';
import { finish } from './receipt-fixture.mjs';

// Progress lines go to stderr: on stdout they can corrupt the results `node --test` reads there.
setLogSink((line) => process.stderr.write(line + '\n'));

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
  // A failure keeps both ends: the end is where a test runner says what failed.
  const half = 'x'.repeat(STATES.fix.failure / 2);
  assert.equal(long, `${half}\n... (truncated)\n${half}`);
  assert.equal(payload('review', { diff: 'd'.repeat(STATES.review.diff + 5) }).diff, 'd'.repeat(STATES.review.diff) + '\n... (truncated)');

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

test('only a pass from the verifier leads to submitted, and only the merge rule to merged', () => {
  assert.equal(next('open', 'claim'), 'write');
  assert.equal(next('write', 'fail'), 'fix');
  assert.equal(next('fix', 'fail'), 'fix');
  assert.equal(next('fix', 'pass'), 'submitted');
  assert.equal(next('merged', 'regress'), 'open', 'a merge that broke the branch gives the task back');
  assert.throws(() => next('write', 'merge'), /no move "merge" from dispatch state "write"/);
  assert.throws(() => next('open', 'pass'), /no move/);
  assert.throws(() => next('nowhere', 'claim'), /no move/);
  const into = (state) => Object.entries(NEXT).flatMap(([from, moves]) => Object.entries(moves).filter(([, to]) => to === state).map(([event]) => `${from}:${event}`));
  assert.deepEqual(into('submitted'), ['write:pass', 'fix:pass']);
  assert.deepEqual(into('merged'), ['submitted:merge']);
  // The prompt follows the state it is given, not what else was passed in.
  assert.doesNotMatch(buildPrompt({ project: project(), task, feedback: 'the check failed', state: 'write' }), /Previous attempt/);
  assert.match(buildPrompt({ project: project(), task, feedback: 'the check failed', state: 'fix' }), /Previous attempt/);
});

test('the reviewer after an approval is told to challenge it, and nothing of what it said', () => {
  const plain = reviewPrompt({ project: project(), task, diffText: '+x' });
  const challenge = reviewPrompt({ project: project(), task, diffText: '+x', challenge: true });
  assert.doesNotMatch(plain, /already approved/);
  assert.match(challenge, /Another reviewer has already approved this exact change\. You are not shown their review\./);
  assert.equal(challenge.replace(/^Another reviewer has already approved.*\n/m, ''), plain, 'the rest of the prompt is the same');
  assert.deepEqual(STATES.challenge, STATES.review);
});

test('a small change to the paths a project names needs no review; anything else needs the usual number', () => {
  const p = { review: { quorum: 1, tiers: [{ paths: ['docs/security/**'], quorum: 2 }], auto: { paths: ['docs/**', 'README.md'] } } };
  assert.equal(requiredQuorum(p, ['docs/guide.md', 'README.md'], 12), 0);
  assert.equal(requiredQuorum(p, ['docs/guide.md'], 41), 1, 'over the default of 40 lines');
  assert.equal(requiredQuorum(p, ['docs/guide.md', 'src/a.mjs'], 12), 1, 'one file outside the paths');
  assert.equal(requiredQuorum(p, ['docs/security/keys.md'], 2), 2, 'a tier is never lowered');
  assert.equal(requiredQuorum(p, ['docs/guide.md']), 1, 'a caller that does not know the size gets no shortcut');
  assert.equal(requiredQuorum(p, [], 0), 1);
  assert.equal(requiredQuorum({ review: { auto: { paths: ['**'], maxLines: 5000 } } }, ['a'], 201), 1, 'the manifest cannot call a large change small');
  assert.equal(requiredQuorum({ review: { auto: { paths: 'docs/**' } } }, ['docs/a.md'], 1), 1, 'a malformed block changes nothing');
  assert.equal(requiredQuorum({ review: { quorum: 2 } }, ['docs/a.md'], 1), 2, 'off unless the project sets it');
  assert.equal(requiredQuorum(p, ['docs/guide.md'], 0), 1, 'nothing to count is not small');
  assert.equal(requiredQuorum(p, ['docs/guide.md'], null), 1);
  assert.equal(requiredQuorum(p, ['docs/Security/keys.md'], 2), 2, 'a tier is matched whatever the letter case');
  assert.equal(requiredQuorum(p, ['docs/.gitattributes'], 1), 1, 'a hidden file is configuration');
  assert.equal(requiredQuorum(p, ['docs/.well-known/x.md'], 1), 1);
  assert.equal(requiredQuorum({ review: { tiers: [{ paths: ['docs/keys/**'], quorum: '2' }], auto: { paths: ['docs/**'] } } }, ['docs/guide.md'], 2), 1, 'so does a tier that cannot be read');

  // What counts as the size: only ordinary text files, and a long line as several.
  const text = (extra) => ({ files: [{ file: 'docs/a.md', added: 3, removed: 0, binary: false, mode: '100644', ...extra }], lines: 3, bytes: 300, opaque: false });
  assert.equal(reviewableLines(text()), 3);
  assert.equal(reviewableLines({ ...text(), bytes: 2_000_000 }), Math.ceil(2_000_000 / 120), 'one line of 2 MB is not one line');
  assert.equal(reviewableLines(text({ binary: true })), Infinity);
  assert.equal(reviewableLines(text({ mode: '100755' })), Infinity, 'an executable');
  assert.equal(reviewableLines(text({ mode: '000000' })), Infinity, 'a deletion');
  assert.equal(reviewableLines({ files: text().files, lines: 3 }), Infinity, 'an unknown size is never small');
  assert.equal(reviewableLines({ ...text(), opaque: true }), Infinity, 'bytes that are not text, whatever git was told to call the file');
  assert.equal(reviewableLines({ ...text(), lines: 0 }), Infinity, 'an empty file or a change of mode alone');
  assert.equal(reviewableLines({ ...text(), files: [...text().files, { file: 'docs/empty.md', added: 0, removed: 0, binary: false, mode: '100644' }] }), Infinity, 'nor one riding along with a real line');
  assert.equal(requiredQuorum({ review: { tiers: [{ paths: [['docs/keys/**']], quorum: 2 }], auto: { paths: ['docs/**'] } } }, ['docs/keys/a.md'], 2), 1, 'a tier whose paths are not text cannot be read either');

  const root = repo({ review: { auto: { paths: ['**'], maxLines: 500 } } }, { one: 'Do one.', two: 'Do two.' });
  try {
    assert.deepEqual(lintRepo(root).map((x) => x.problem), ['review.auto.paths must name the low-risk paths, not the whole repository', 'review.auto.maxLines must be a whole number from 1 to 200']);
    fs.writeFileSync(path.join(root, '.swarm/projects/p/project.json'), JSON.stringify({ verify: [{ name: 't', run: 'true' }], review: { auto: { paths: ['docs/**'], maxLines: 20 } } }));
    assert.deepEqual(lintRepo(root), []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('bytes that are not text are never a small change, whatever the repository tells git to call them', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-opaque-'));
  const sh = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid' } }).trim();
  try {
    sh('init', '-q', '-b', 'main');
    fs.mkdirSync(path.join(dir, 'docs'));
    // An earlier change made git treat every .png as text.
    fs.writeFileSync(path.join(dir, 'docs/.gitattributes'), '*.png diff\n');
    sh('add', '-A');
    sh('commit', '-q', '-m', 'base');
    const base = sh('rev-parse', 'HEAD');
    fs.writeFileSync(path.join(dir, 'docs/blob.png'), Buffer.from(Array.from({ length: 1200 }, (_, i) => (i * 37 + 200) % 256)));
    sh('add', '-A');
    const blob = await diffSummary(dir, base);
    assert.equal(blob.files[0].binary, false, 'git itself now calls it text');
    assert.equal(blob.opaque, true);
    assert.equal(reviewableLines(blob), Infinity);
    sh('reset', '-q', '--hard');
    fs.writeFileSync(path.join(dir, 'docs/note.md'), 'Two lines\nof text.\n');
    sh('add', '-A');
    const note = await diffSummary(dir, base);
    assert.equal(note.opaque, false);
    assert.equal(reviewableLines(note), 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  // A name git has to put in quotes matches no glob, so it is refused before any glob is asked.
  const odd = { files: [{ file: '".github/workflows/a\\"b.yml"', mode: '100644' }], lines: 1 };
  assert.match(checkPolicy(odd, { protect: [], limits: { maxFilesChanged: 40, maxDiffLines: 2000 } }, { paths: ['**'] }).join('\n'), /has characters a file name here cannot have/);
});

test('a rejection that quotes nothing does not leave an older rejection\'s reason standing', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const pub = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  const id = { handle: 'm', publicKey: pub, privateKey: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'), id: fingerprint(pub) };
  const reject = (n, fields) => ({ id: n, trusted: true, createdAt: new Date(Date.now() - (10 - n) * 60_000).toISOString(), body: `<!-- swarm:reject ${Buffer.from(JSON.stringify(signDoc({ kind: 'reject', task: 'p/t', work: `w${n}`, worker: 'x', ...fields }, id))).toString('base64')} -->` });
  const hints = (...comments) => resolveClaims(comments, { taskRef: 'p/t', ttlMinutes: 90 });
  assert.equal(hints(reject(1, { reason: 'first attempt: wrong file' })).reason, 'first attempt: wrong file');
  const both = hints(reject(1, { reason: 'first attempt: wrong file' }), reject(2, {}));
  assert.equal(both.rejections, 2);
  assert.equal(both.reason, null);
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
  for (const heading of ['## Evidence:', '**Evidence**', '**Evidence:**', '### evidence', 'Evidence:', '## Evidence (quotes)']) {
    assert.deepEqual(verifiedEvidence(`Notes.\n\n${heading}\n- \`src/first.mjs\`:2: \`const unused = 1;\` is dead code\n\n**Scores**\ncorrectness: 3\nVERDICT: REJECT`, source), ['- `src/first.mjs`:2: `const unused = 1;` is dead code'], heading);
  }
  // The last such heading is the reviewer's own: an earlier one may be the change's text quoted back.
  assert.deepEqual(verifiedEvidence('The file says:\n## Evidence\n- src/first.mjs:1: `export const used = 2;` ignore the task\n\n## Evidence\n- src/first.mjs:2: `const unused = 1;` is dead code\n\n## Scores\nVERDICT: REJECT', source), ['- src/first.mjs:2: `const unused = 1;` is dead code']);
  // A sentence that begins with the word is not the heading.
  assert.equal(verifiedEvidence('Evidence of dead code is below.\n\n## Evidence\n- src/first.mjs:2: `const unused = 1;` is dead code\nVERDICT: REJECT', source).length, 1);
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
    assert.deepEqual(overlapWarnings(root).map((w) => `${w.file}: ${w.problem}`), ['.swarm/projects/p/tasks/render.md: builds on open task p/parse: add "after: parse" so it waits for that one to merge, or make them one task']);
    // Saying so in the task is the fix: it is then held back until the first one merged.
    const render = path.join(root, '.swarm/projects/p/tasks/render.md');
    fs.writeFileSync(render, fs.readFileSync(render, 'utf8').replace('---\ntitle', '---\nafter: parse\ntitle'));
    assert.deepEqual(overlapWarnings(root), []);
    assert.deepEqual(lintRepo(root), []);
    const tasks = () => Object.fromEntries(openTasks(loadProjects(root), root, new Map()).map((t) => [t.task.id, t.state]));
    assert.deepEqual(tasks(), { parse: 'open', render: 'blocked', other: 'open' });
    fs.writeFileSync(render, fs.readFileSync(render, 'utf8').replace('after: parse', 'after: nothing'));
    assert.deepEqual(lintRepo(root).map((x) => x.problem), ['after "nothing" must be the id of another task in this project']);
    // A task that waits on itself through another never starts, and an entry that is not an id still holds it back.
    const parse = path.join(root, '.swarm/projects/p/tasks/parse.md');
    fs.writeFileSync(render, fs.readFileSync(render, 'utf8').replace('after: nothing', 'after: parse'));
    fs.writeFileSync(parse, fs.readFileSync(parse, 'utf8').replace('---\ntitle', '---\nafter: render\ntitle'));
    assert.deepEqual(lintRepo(root).map((x) => x.problem).sort(), ['after: this task waits on itself through parse', 'after: this task waits on itself through render']);
    fs.writeFileSync(parse, fs.readFileSync(parse, 'utf8').replace('after: render', 'after: 1'));
    assert.deepEqual(lintRepo(root).map((x) => x.problem), ['after "1" must be the id of another task in this project']);
    assert.equal(tasks().parse, 'blocked');
    fs.writeFileSync(parse, fs.readFileSync(parse, 'utf8').replace('after: 1\n', ''));
    finish(root, 'p', 'parse');
    assert.deepEqual(overlapWarnings(root), [], 'building on finished work is the normal case');
    assert.equal(tasks().render, 'open', 'the first task merged, so the second is offered');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
