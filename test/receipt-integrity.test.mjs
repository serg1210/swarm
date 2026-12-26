// A receipt is credit and it finishes a task, so it counts only when it is signed and stored at the
// path its own project, task and signer name. And a pull request that adds or edits one is checked
// as a submission, whatever its title says.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { worker, signedReceipt, storeReceipt } from './receipt-fixture.mjs';
import { completedTasks, loadProject, receiptPath, waitsOn } from '../src/project.mjs';
import { buildReceipt, readLedger } from '../src/receipt.mjs';
import { leaderboard, receiptImpact } from '../src/ledger.mjs';
import { projectSummaries } from '../src/cli.mjs';
import { lintRepo } from '../src/lint.mjs';
import { diffSummary } from '../src/verify.mjs';

const bin = fileURLToPath(new URL('../bin/swarm.mjs', import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-receipts-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const signed = (who, project, task, extra = {}) => signedReceipt(who, project, task, { base: 'a'.repeat(40), work: 'b'.repeat(40), tree: 'c'.repeat(40),
  linesChanged: 14, usage: { costUsd: 0.08, inputTokens: 100, outputTokens: 50 }, ...extra });

function checkout(name) {
  const root = path.join(tmp, name);
  const write = (file, text) => { fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true }); fs.writeFileSync(path.join(root, file), text); };
  const manifest = JSON.stringify({ name: 'P', paths: ['src/**'], verify: [{ name: 'test', run: 'true' }] });
  write('.swarm/projects/demo/project.json', manifest);
  write('.swarm/projects/demo/tasks/one.md', '---\ntitle: One\n---\nDo one.');
  write('.swarm/projects/demo/tasks/two.md', '---\ntitle: Two\n---\nDo two.');
  write('.swarm/projects/demo/tasks/three.md', '---\ntitle: Three\nafter: one\n---\nDo three.');
  write('.swarm/projects/other/project.json', manifest);
  write('.swarm/projects/other/tasks/one.md', '---\ntitle: One, elsewhere\n---\nDo one.');
  const store = (receipt, file) => storeReceipt(root, receipt, file);
  // What the ledger, the project page and the queue each say about this checkout.
  const read = () => {
    const receipts = readLedger(root);
    const { totals } = leaderboard(receipts);
    const page = projectSummaries(root, receipts).find(p => p.id === 'demo').tasks;
    return { tasks: totals.tasks, invalid: totals.invalidReceipts, costUsd: totals.costUsd, merged: receiptImpact(receipts).merged,
      done: [...completedTasks(root, 'demo')].sort(), shownDone: page.filter(t => t.state === 'done').map(t => t.ref).sort(),
      threeWaits: waitsOn(loadProject(root, 'demo').tasks.find(t => t.id === 'three'), completedTasks(root, 'demo')) };
  };
  return { root, write, store, read };
}

test('credit and finished tasks follow the receipts: none, one, two', () => {
  const { store, read } = checkout('grow');
  const [alice, bob] = [worker('alice'), worker('bob')];
  assert.deepEqual(read(), { tasks: 0, invalid: 0, costUsd: 0, merged: 0, done: [], shownDone: [], threeWaits: true });
  store(signed(alice, 'demo', 'one'));
  assert.deepEqual(read(), { tasks: 1, invalid: 0, costUsd: 0.08, merged: 1, done: ['one'], shownDone: ['demo/one'], threeWaits: false });
  store(signed(bob, 'demo', 'two'));
  assert.deepEqual(read(), { tasks: 2, invalid: 0, costUsd: 0.16, merged: 2, done: ['one', 'two'], shownDone: ['demo/one', 'demo/two'], threeWaits: false });
});

test('a copy of a signed receipt under another name earns nothing and finishes nothing', () => {
  const { root, store, read } = checkout('copy');
  const alice = worker('alice');
  const receipt = signed(alice, 'demo', 'one');
  store(receipt);
  const before = read();
  const copies = [
    store(receipt, '.swarm/receipts/demo/one/copy.json'), // a second name beside the original
    store(receipt, `.swarm/receipts/demo/two/${alice.id}.json`), // under a task it was not signed for
    store(receipt, `.swarm/receipts/other/one/${alice.id}.json`), // under a project it was not signed for
  ];
  assert.deepEqual(read(), { ...before, invalid: 3 });
  assert.deepEqual([...completedTasks(root, 'other')], []);
  // Lint names each copy, so it cannot sit in the repository unnoticed.
  const flagged = lintRepo(root).filter(p => /receipt/.test(p.problem)).map(p => p.file).sort();
  assert.deepEqual(flagged, [...copies].sort());
});

test('a receipt edited after signing earns nothing, leaves its task open and keeps later tasks waiting', () => {
  const { root, store, read } = checkout('edited');
  const alice = worker('alice');
  const file = store({ ...signed(alice, 'demo', 'one'), usage: { costUsd: 9999, inputTokens: 100, outputTokens: 50 } });
  assert.deepEqual(read(), { tasks: 0, invalid: 1, costUsd: 0, merged: 0, done: [], shownDone: [], threeWaits: true });
  assert.deepEqual(lintRepo(root).filter(p => /receipt/.test(p.problem)).map(p => p.file), [file]);
  // Unreadable JSON is the same: not credit, not a finished task, and named by lint.
  fs.writeFileSync(path.join(root, file), '{');
  assert.deepEqual(read().done, []);
  assert.deepEqual(lintRepo(root).filter(p => /receipt/.test(p.problem)).map(p => p.file), [file]);
});

test('the same task name in two projects, two workers on one task, and maintainer work all keep counting', () => {
  const { root, write, store, read } = checkout('kept');
  const [alice, bob] = [worker('alice'), worker('bob')];
  store(signed(alice, 'demo', 'one'));
  store(signed(alice, 'other', 'one'));
  store(signed(bob, 'demo', 'one')); // a second worker on the same task: two receipts, one finished task
  const now = read();
  assert.deepEqual({ tasks: now.tasks, invalid: now.invalid, merged: now.merged, done: now.done }, { tasks: 3, invalid: 0, merged: 2, done: ['one'] });
  assert.deepEqual([...completedTasks(root, 'other')], ['one']);
  // A task the maintainer delivered has no receipt and is still done.
  write('.swarm/projects/demo/tasks/two.md', '---\ntitle: Two\nstatus: blocked\ndeliveredBy: maintainer\n---\nDo two.');
  write('.swarm/projects/demo/tasks/two.test.mjs', '');
  assert.deepEqual(read().done, ['one', 'two']);
  assert.deepEqual(lintRepo(root).filter(p => /receipt/.test(p.problem)), []);
});

test('a receipt whose project or task is not one folder name, or whose key is not text, earns nothing and breaks nothing', () => {
  const { root, write, store, read } = checkout('names');
  const alice = worker('alice');
  const files = [
    store(signed(alice, '', 'two'), `.swarm/receipts/two/${alice.id}.json`), // no project: the path closes up over the gap
    store(signed(alice, 'demo', '..'), `.swarm/receipts/${alice.id}.json`), // ".." as the task steps out of the project's folder
    store(signed(alice, 'x/../demo', 'one'), `.swarm/receipts/demo/one/${alice.id}.json`), // a detour that ends in another project's task
    store(signed(alice, 'demo', 'one/deep'), `.swarm/receipts/demo/one/deep/${alice.id}.json`), // a folder below a real task
    '.swarm/receipts/demo/two/x.json',
  ];
  write(files.at(-1), JSON.stringify({ kind: 'receipt', project: 'demo', task: 'two', sig: 'x', signer: { publicKey: 123, id: 'x' } }));
  assert.deepEqual(read(), { tasks: 0, invalid: 5, costUsd: 0, merged: 0, done: [], shownDone: [], threeWaits: true });
  assert.deepEqual(lintRepo(root).filter(p => /receipt/.test(p.problem)).map(p => p.file).sort(), [...files].sort());
});

// The check a pull request runs: `swarm ci`. The title is the contributor's to write, so it decides nothing.
test('a pull request that adds or edits a receipt is checked as a submission whatever its title says', async () => {
  const cwd = path.join(tmp, 'ci');
  const env = { ...process.env, SWARM_NO_AUTO_UPDATE: '1', NO_COLOR: '1', GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.org', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.org' };
  const write = (file, text) => { fs.mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true }); fs.writeFileSync(path.join(cwd, file), text); };
  const git = (...args) => { const r = spawnSync('git', args, { cwd, env, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
  const ci = (title) => { const r = spawnSync(process.execPath, [bin, 'ci', '--base', base, '--title', title, '--unsafe-no-sandbox'], { cwd, env, encoding: 'utf8' }); return { status: r.status, out: r.stdout + r.stderr }; };
  write('.swarm/projects/demo/project.json', JSON.stringify({ name: 'P', paths: ['src/**'], protect: ['accept.test.mjs'], verify: [{ name: 'test', run: 'true' }] }));
  write('.swarm/projects/demo/tasks/one.md', '---\ntitle: One\n---\nDo one.');
  write('accept.test.mjs', '// the protected acceptance test\n');
  write('src/a.mjs', 'export const a = 0;\n');
  git('init', '-q', '-b', 'main'); git('add', '-A'); git('commit', '-qm', 'seed');
  const base = git('rev-parse', 'HEAD');
  const project = loadProject(cwd, 'demo');
  const alice = worker('alice');

  // A real submission: the work, then the receipt alone.
  write('src/a.mjs', 'export const a = 1;\n');
  git('commit', '-qam', 'Work');
  const work = git('rev-parse', 'HEAD');
  const receipt = buildReceipt({ project, task: project.tasks[0], base, work, tree: git('rev-parse', 'HEAD^{tree}'),
    diff: await diffSummary(cwd, base, work), agent: {}, usage: {}, verify: { results: [] }, attempts: 1, sandbox: 'none', identity: alice });
  const file = receiptPath('demo', 'one', alice.id);
  write(file, JSON.stringify(receipt));
  git('add', '-A'); git('commit', '-qm', 'Receipt');
  const good = git('rev-parse', 'HEAD');
  for (const title of ['[swarm] demo/one: One', 'Tidy up']) assert.equal(ci(title).status, 0, title + '\n' + ci(title).out);

  // The same submission with the protected test changed inside the receipt commit (#389).
  write('accept.test.mjs', '// the protected acceptance test, weakened\n');
  git('add', '-A'); git('commit', '-q', '--amend', '-m', 'Receipt');
  for (const title of ['[swarm] demo/one: One', 'Tidy up', '']) {
    const r = ci(title);
    assert.equal(r.status, 1, JSON.stringify(title) + '\n' + r.out);
    assert.match(r.out, /receipt commit must add exactly one receipt file/);
    assert.equal(/adds or edits a receipt \(\.swarm\/receipts\/demo\/one\//.test(r.out), !title.startsWith('[swarm] '), r.out);
  }

  // An ordinary change that edits a merged receipt, or adds a copy of one, is refused too.
  git('reset', '-q', '--hard', good);
  const merged = git('rev-parse', 'HEAD');
  const from = (ref, title) => { const r = spawnSync(process.execPath, [bin, 'ci', '--base', ref, '--title', title, '--unsafe-no-sandbox'], { cwd, env, encoding: 'utf8' }); return { status: r.status, out: r.stdout + r.stderr }; };
  write(file, JSON.stringify({ ...receipt, usage: { costUsd: 9999 } }));
  git('commit', '-qam', 'Edit a receipt');
  assert.equal(from(merged, 'Fix a typo').status, 1);
  git('reset', '-q', '--hard', merged);
  write('.swarm/receipts/demo/one/copy.json', JSON.stringify(receipt));
  git('add', '-A'); git('commit', '-qm', 'Copy a receipt');
  assert.equal(from(merged, 'Fix a typo').status, 1);

  // The same folders under another letter case: a Mac or Windows checkout reads them as `.swarm/receipts`.
  git('reset', '-q', '--hard', merged);
  git('config', 'core.ignorecase', 'false'); // as on Linux, where the check runs: on a Mac git would match either case by itself
  const blob = git('rev-parse', `HEAD:${file}`);
  git('update-index', '--add', '--cacheinfo', `100644,${blob},.Swarm/Receipts/demo/one/copy.json`);
  git('commit', '-qm', 'Copy a receipt under another case');
  assert.match(git('ls-tree', '-r', '--name-only', 'HEAD'), /^\.Swarm\/Receipts\/demo\/one\/copy\.json$/m);
  assert.equal(from(merged, 'Fix a typo').status, 1);

  // Names git prints in quotes, a letter a Mac folds to `s`, and a mark it ignores: each is the receipts folder to some checkout.
  for (const name of ['.swarm/receipts/de"mo/one/copy.json', '.swarm/receipts/demo/t\\wo/copy.json', '.swarm/receipt\u017f/demo/one/copy.json', '.\u017fwarm/receipts/demo/one/copy.json', '.swarm/rece\u200dipts/demo/one/copy.json']) {
    git('reset', '-q', '--hard', merged);
    git('update-index', '--add', '--cacheinfo', `100644,${blob},${name}`);
    git('commit', '-qm', 'Copy a receipt under an odd name');
    const r = from(merged, 'Fix a typo');
    assert.equal(r.status, 1, name + '\n' + r.out);
    assert.ok(r.out.includes(`adds or edits a receipt (${name})`), r.out);
  }

  // A receipt among so many changed names that the list passes what a command's output is cut at.
  git('reset', '-q', '--hard', merged);
  const empty = spawnSync('git', ['hash-object', '-w', '--stdin'], { cwd, env, input: '', encoding: 'utf8' }).stdout.trim();
  const deep = `${'a'.repeat(250)}/`.repeat(15);
  const pad = (dir, n) => Array.from({ length: n }, (_, i) => `100644 ${empty}\t${dir}/${deep}${i}\n`).join('');
  const names = `${pad('-pad', 2400)}100644 ${blob}\t.swarm/receipts/demo/one/copy.json\n${pad('zpad', 100)}`; // git lists by byte order: the receipt lands past 8 MB
  assert.equal(spawnSync('git', ['update-index', '--index-info'], { cwd, env, input: names, encoding: 'utf8' }).status, 0);
  git('commit', '-qm', 'Many files');
  const many = from(merged, 'Fix a typo');
  assert.equal(many.status, 1, many.out.slice(0, 2000));
  assert.ok(many.out.includes('adds or edits a receipt (.swarm/receipts/demo/one/copy.json)'), many.out.slice(0, 2000));

  // Another repository linked in as a task's receipt folder, with the setting that hides it from a diff.
  git('reset', '-q', '--hard', merged);
  write('.gitmodules', '[submodule "two"]\n\tpath = .swarm/receipts/demo/two\n\turl = https://example.org/two.git\n\tignore = all\n');
  git('add', '.gitmodules');
  git('update-index', '--add', '--cacheinfo', `160000,${merged},.swarm/receipts/demo/two`);
  git('commit', '-qm', 'Link a repository');
  assert.deepEqual((await diffSummary(cwd, merged, 'HEAD')).files.map((f) => f.file).sort(), ['.gitmodules', '.swarm/receipts/demo/two']);
  const linked = from(merged, 'Fix a typo');
  assert.equal(linked.status, 1, linked.out);
  assert.ok(linked.out.includes('adds or edits a receipt (.swarm/receipts/demo/two)'), linked.out);

  // `.swarm` moved aside with a link in its place: the folder the readers open is no longer in the diff.
  git('reset', '-q', '--hard', merged);
  git('mv', '.swarm', 'dotswarm');
  fs.symlinkSync('dotswarm', path.join(cwd, '.swarm'));
  write('dotswarm/receipts/demo/one/copy.json', JSON.stringify(receipt));
  git('add', '-A'); git('commit', '-qm', 'Move the folder');
  assert.equal(from(merged, 'Tidy the layout').status, 1);
  git('reset', '-q', '--hard', merged);
  fs.rmSync(path.join(cwd, 'dotswarm'), { recursive: true, force: true });

  // A receipt signed for no project, stored where the gap closes up: not a submission for any task.
  git('reset', '-q', '--hard', base);
  write('src/a.mjs', 'export const a = 2;\n');
  git('commit', '-qam', 'Work');
  const again = git('rev-parse', 'HEAD');
  const nameless = buildReceipt({ project: { ...project, id: '' }, task: project.tasks[0], base, work: again, tree: git('rev-parse', 'HEAD^{tree}'),
    diff: await diffSummary(cwd, base, again), agent: {}, usage: {}, verify: { results: [] }, attempts: 1, sandbox: 'none', identity: alice });
  write(`.swarm/receipts/one/${alice.id}.json`, JSON.stringify(nameless));
  git('add', '-A'); git('commit', '-qm', 'Receipt');
  for (const title of ['[swarm] demo/one: One', 'Tidy up']) {
    const r = ci(title);
    assert.equal(r.status, 1, title + '\n' + r.out);
    assert.match(r.out, /must each be one id/);
  }
  git('reset', '-q', '--hard', good);

  // Removing a receipt, and changes that touch none, stay ordinary: the project's own checks decide.
  git('reset', '-q', '--hard', merged);
  git('rm', '-q', file); git('commit', '-qm', 'Remove a receipt');
  assert.equal(from(merged, 'Remove a wrong receipt').status, 0, from(merged, 'Remove a wrong receipt').out);
  git('reset', '-q', '--hard', merged);
  write('README.md', 'hello\n');
  git('add', '-A'); git('commit', '-qm', 'Docs');
  assert.equal(from(merged, 'Docs').status, 0, from(merged, 'Docs').out);
});
