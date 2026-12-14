import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { removeTree } from '../src/util.mjs';
import { lintRepo, overlapWarnings, parseOverlapVerdict, agentOverlapWarnings } from '../src/lint.mjs';
import * as mock from '../src/runners/mock.mjs';

function repo(tasks, doneIds = []) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lint-overlap-'));
  fs.mkdirSync(path.join(root, '.swarm/projects/p/tasks'), { recursive: true });
  fs.writeFileSync(path.join(root, '.swarm/projects/p/project.json'), '{"name":"P","verify":[{"name":"t","run":"true"}]}');
  for (const [id, title, paths, goal] of tasks) {
    fs.writeFileSync(path.join(root, `.swarm/projects/p/tasks/${id}.md`), `---\ntitle: ${title}\npaths: ${JSON.stringify(paths)}\n---\n## Goal\n\n${goal}\n\n## Acceptance\n\n- done\n`);
  }
  for (const id of doneIds) {
    fs.mkdirSync(path.join(root, `.swarm/receipts/p/${id}`), { recursive: true });
    fs.writeFileSync(path.join(root, `.swarm/receipts/p/${id}/w.json`), '{}');
  }
  return root;
}

const badge = ['badge', 'Add a README badge showing verified task count', ['src/badge.mjs'], 'Render an SVG badge from the ledger.'];

test('a ready task that reads like a done one is flagged', () => {
  const root = repo([badge, ['badge-again', 'README badge showing the verified task count', ['src/badge.mjs'], 'Show adopters a badge.']], ['badge']);
  const w = overlapWarnings(root);
  assert.equal(w.length, 1, JSON.stringify(w));
  assert.match(w[0].file, /badge-again\.md$/);
  assert.match(w[0].problem, /p\/badge, which is already done/);
  assert.deepEqual(lintRepo(root), [], 'warnings stay out of the structural problems');
});

test('two open tasks over the same paths with a similar goal are flagged', () => {
  const root = repo([
    ['retry-a', 'Retry failed GitHub API calls', ['src/board/**'], 'Retry transient GitHub API failures with backoff so a sync survives a blip.'],
    ['retry-b', 'Back off and retry GitHub calls', ['src/board/github.mjs'], 'Retry transient GitHub API failures with backoff so a sync survives a blip.'],
  ]);
  const w = overlapWarnings(root);
  assert.equal(w.length, 1, JSON.stringify(w));
  assert.match(w[0].problem, /overlaps open task p\/retry-b/);
});

test('distinct tasks, disjoint paths and draft tasks pass clean', () => {
  const root = repo([
    badge,
    ['docs-faq', 'Write a FAQ page for volunteers', ['docs/faq.md'], 'Answer the questions new volunteers ask most.'],
    // Same wording but disjoint paths: two separate changes.
    ['retry-a', 'Retry failed API calls', ['src/board/**'], 'Retry transient failures with backoff.'],
    ['retry-b', 'Retry failed API calls', ['site/**'], 'Retry transient failures with backoff.'],
  ]);
  assert.deepEqual(overlapWarnings(root), []);
  // A draft is not offered yet, so it is not compared.
  fs.writeFileSync(path.join(root, '.swarm/projects/p/tasks/badge2.md'), `---\ntitle: ${badge[1]}\nstatus: draft\n---\nBody\n`);
  assert.deepEqual(overlapWarnings(root), []);
  assert.deepEqual(overlapWarnings(fs.mkdtempSync(path.join(os.tmpdir(), 'lint-empty-'))), []);
});

test('parseOverlapVerdict reads the final line', () => {
  assert.deepEqual(parseOverlapVerdict('Looked around.\nALREADY_DONE: src/badge.mjs exists'), { verdict: 'already-done', other: null, reason: 'src/badge.mjs exists' });
  assert.deepEqual(parseOverlapVerdict('x\nOVERLAPS p/retry-a: same change'), { verdict: 'overlaps', other: 'p/retry-a', reason: 'same change' });
  assert.equal(parseOverlapVerdict('OK: new work').verdict, 'ok');
  assert.equal(parseOverlapVerdict('no verdict here'), null);
});

test('agentOverlapWarnings asks a read-only agent per ready, unfinished task', async () => {
  const root = repo([badge, ['docs-faq', 'Write a FAQ page', ['docs/faq.md'], 'Answer questions.']], ['badge']);
  const calls = [];
  const runner = {
    name: 'fake',
    async runAgent(opts) {
      calls.push(opts);
      return { ok: true, summary: 'Checked.\nALREADY_DONE: docs/faq.md already answers these' };
    },
  };
  const w = await agentOverlapWarnings(root, runner, { budgetUsd: 0.5 });
  assert.equal(calls.length, 1, 'the done task is not checked');
  assert.equal(calls[0].readOnly, true);
  assert.equal(calls[0].cwd, root);
  assert.match(calls[0].prompt, /p\/badge \(done\)/);
  assert.equal(w.length, 1);
  assert.match(w[0].problem, /already does this: docs\/faq\.md/);

  process.env.SWARM_MOCK_CMD = 'echo "OK: new work"';
  try {
    assert.deepEqual(await agentOverlapWarnings(root, mock, { taskRef: 'p/docs-faq' }), []);
  } finally {
    delete process.env.SWARM_MOCK_CMD;
  }
});

test('a malformed paths field is left to lintRepo instead of crashing the overlap check', () => {
  const root = repo([['a', 'Write a FAQ page', 'src/**', 'Answer questions.'], ['b', 'Write a FAQ page', [1, 'docs/faq.md'], 'Answer questions.']]);
  assert.doesNotThrow(() => overlapWarnings(root));
});

test('agent checks stop on a runner that cannot start, stop at --max-tasks, and report an unknown task', async () => {
  const tasks = ['x', 'y', 'z'].map((id) => [id, `Task ${id}`, [`src/${id}.mjs`], `Do ${id}.`]);
  const root = repo(tasks);
  let calls = 0;
  const broken = { name: 'broken', async runAgent() { calls++; throw new Error('spawn codex ENOENT'); } };
  const stopped = await agentOverlapWarnings(root, broken, {});
  assert.equal(calls, 1, 'one failed start is enough');
  assert.deepEqual(stopped.map((w) => w.problem), ['agent check stopped: spawn codex ENOENT']);

  const ok = { name: 'ok', async runAgent() { calls++; return { ok: true, summary: 'OK: new' }; } };
  calls = 0;
  const capped = await agentOverlapWarnings(root, ok, { maxTasks: 2 });
  assert.equal(calls, 2);
  assert.match(capped[0].problem, /not checked: --max-tasks 2 reached \(1 left\)/);

  assert.deepEqual(await agentOverlapWarnings(root, ok, { taskRef: 'p/nope' }), [{ file: 'p/nope', problem: 'no such task to check' }]);
  for (const maxTasks of [NaN, 0, 1.5, -1]) await assert.rejects(agentOverlapWarnings(root, ok, { maxTasks }), /--max-tasks/);
  calls = 0;
  const loggedOut = { name: 'claude', async runAgent() { calls++; return { ok: false, started: false, error: 'not logged in' }; } };
  assert.deepEqual((await agentOverlapWarnings(root, loggedOut, {})).map((w) => w.problem), ['agent check stopped: not logged in']);
  assert.equal(calls, 1);
});

test('lint --ask-agent with Codex keeps its temp folder out of the checkout and removes it', () => {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'lint-codex-')));
  try {
    // The checkout sits outside both of the child's roots (its SWARM_HOME and TMPDIR), as a volunteer's own does.
    const root = repo([badge]);
    const checkout = path.join(base, 'checkout');
    fs.renameSync(root, checkout);
    const bin = path.join(base, 'bin'), seen = path.join(base, 'seen');
    fs.mkdirSync(bin);
    // A stand-in Codex: answers the version check, records its temp folder and leaves a read-only directory there.
    fs.writeFileSync(path.join(bin, 'codex'), `#!/bin/sh\nif [ "$1" = "--version" ]; then echo "codex-cli 0.169.1"; exit 0; fi\ncat >/dev/null\necho "$TMPDIR" > ${JSON.stringify(seen)}\nmkdir -p "$TMPDIR/ro/in" && touch "$TMPDIR/ro/in/f" && chmod 500 "$TMPDIR/ro/in" "$TMPDIR/ro"\n`, { mode: 0o755 });
    for (const d of ['home', 'tmp', 'codex']) fs.mkdirSync(path.join(base, d));
    const script = `import { agentOverlapWarnings } from ${JSON.stringify(new URL('../src/lint.mjs', import.meta.url).href)};
      import * as codex from ${JSON.stringify(new URL('../src/runners/codex.mjs', import.meta.url).href)};
      import { setProgressSink } from ${JSON.stringify(new URL('../src/util.mjs', import.meta.url).href)};
      const notes = []; setProgressSink((m) => notes.push(m));
      await agentOverlapWarnings(process.argv[1], codex, { timeoutMs: 20000 });
      console.log(JSON.stringify(notes));`;
    const out = execFileSync(process.execPath, ['--input-type=module', '-e', script, checkout], {
      encoding: 'utf8', timeout: 60000,
      env: { ...process.env, PATH: bin + path.delimiter + process.env.PATH, SWARM_HOME: path.join(base, 'home'), TMPDIR: path.join(base, 'tmp'), CODEX_HOME: path.join(base, 'codex'), NO_COLOR: '1' },
    });
    assert.deepEqual(JSON.parse(out).filter((m) => /Refusing|Could not remove/.test(m)), []);
    const tmpDir = fs.readFileSync(seen, 'utf8').trim();
    assert.equal(path.dirname(tmpDir), path.join(base, 'home', 'tmp'));
    assert.equal(fs.existsSync(tmpDir), false);
    assert.deepEqual(fs.readdirSync(base).filter((n) => n.startsWith('checkout-tmp-')), []);
  } finally {
    removeTree(base); // a failure can leave the read-only directory behind
  }
});
