// Coordination guards: project rules with owners and sunset dates, a per-worker claim quota,
// evidence-backed reviews, and the check of the branch after merging work built on an old base.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { finish } from './receipt-fixture.mjs';

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-coord-')));
process.env.SWARM_HOME = path.join(tmp, 'home'); // read when util.mjs loads, so set before the imports below
// Progress lines go to stderr: on stdout they can corrupt the results `node --test` reads there.
const { setLogSink } = await import('../src/util.mjs');
setLogSink((line) => process.stderr.write(line + '\n'));
const { activeRules, MAX_RULES } = await import('../src/project.mjs');
const { lintRepo, lapsedRuleWarnings } = await import('../src/lint.mjs');
const { buildPrompt, atClaimQuota } = await import('../src/worker.mjs');
const { reviewPrompt } = await import('../src/review.mjs');
const { verifyMerged } = await import('../src/merge.mjs');
const { resolveRepo, syncMirror } = await import('../src/repo.mjs');

const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const rule = (text, until = day(30), owner = '@maint') => ({ rule: text, owner, until });

test('only owned, unexpired rules reach the prompts, at most MAX_RULES of them', () => {
  const rules = [rule('Use the API only for urgent merges.'), rule('Old habit.', day(-1)), rule('Nobody owns this.', day(30), ''), { rule: 'No date.', owner: '@m' }, rule('Bad date.', '9999'), rule('Loose date.', '2099-3-1')];
  assert.deepEqual(activeRules({ rules }), ['Use the API only for urgent merges.']);
  assert.equal(activeRules({ rules: Array.from({ length: 12 }, (_, i) => rule(`r${i}`)) }).length, MAX_RULES);
  const project = { id: 'p', verify: [], protect: [], rules };
  const task = { ref: 'p/t', title: 'T', body: 'b', paths: ['**'], verify: [] };
  const prompt = buildPrompt({ project, task });
  assert.match(prompt, /^- Use the API only for urgent merges\.$/m);
  assert.doesNotMatch(prompt, /Old habit|Nobody owns|No date|Bad date|Loose date/);
  const review = reviewPrompt({ project, task, diffText: '' });
  assert.match(review, /keep the project rule: Use the API only for urgent merges\./);
  assert.match(review, /`## Evidence` section with one line for each problem you found/);
});

test('lint caps the rulebook and requires an owner and a near sunset date', () => {
  const root = path.join(tmp, 'lint');
  fs.mkdirSync(path.join(root, '.swarm/projects/p/tasks'), { recursive: true });
  const manifest = (extra) => fs.writeFileSync(path.join(root, '.swarm/projects/p/project.json'), JSON.stringify({ name: 'P', verify: [{ name: 't', run: 'true' }], ...extra }));
  fs.writeFileSync(path.join(root, '.swarm/projects/p/tasks/ok.md'), '---\ntitle: T\n---\nBody\n');
  manifest({ rules: [rule('Fine.')], limits: { claimsPerWorker: 2 } });
  assert.deepEqual(lintRepo(root), []);
  manifest({ rules: [rule('Lapsed.', day(-2)), rule('Forever.', day(400)), rule('Orphan.', day(30), ' '), rule('Bad date.', '2027-02-30')], limits: { claimsPerWorker: 0 } });
  const problems = lintRepo(root).map((p) => p.problem).join('\n');
  // A date passing must not fail every contributor's CI: lapsed is a warning only.
  assert.doesNotMatch(problems, /lapsed/);
  assert.match(lapsedRuleWarnings(root).map((p) => p.problem).join('\n'), /rules\[0\] lapsed/);
  assert.match(problems, /rules\[1\] runs past/);
  assert.match(problems, /rules\[2\] needs an owner/);
  assert.match(problems, /rules\[3\] needs an "until" date/);
  assert.match(problems, /claimsPerWorker must be a whole number/);
  manifest({ rules: Array.from({ length: MAX_RULES + 1 }, (_, i) => rule(`r${i}`)) });
  assert.match(lintRepo(root).map((p) => p.problem).join('\n'), /retire one before adding another/);
});

test('a worker at its claim quota takes no new task; submitted work does not count', () => {
  const project = { limits: { claimsPerWorker: 2 }, tasks: [{ ref: 'p/a' }, { ref: 'p/b' }, { ref: 'p/c' }] };
  const claims = new Map([['p/a', [{ mine: true }]], ['p/b', [{ mine: true, submitted: true }, { mine: false }]]]);
  assert.equal(atClaimQuota(project, claims), false);
  claims.set('p/c', [{ mine: true }]);
  assert.equal(atClaimQuota(project, claims), true);
  assert.equal(atClaimQuota({ ...project, limits: {} }, claims), false);
  // A claim left on a finished task (its receipt is on the branch) holds no place.
  const dir = path.join(tmp, 'quota');
  finish(dir, 'p', 'c');
  const withIds = { ...project, id: 'p', tasks: project.tasks.map((t) => ({ ...t, id: t.ref.split('/')[1] })) };
  assert.equal(atClaimQuota(withIds, claims, dir), false);
});

test('after a merge, the merged task\'s checks run on the branch as it now stands', async () => {
  const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid', GIT_CONFIG_GLOBAL: '/dev/null' };
  const sh = (args, cwd) => assert.equal(spawnSync('git', args, { cwd, env }).status, 0, args.join(' '));
  const seed = path.join(tmp, 'seed');
  const remote = path.join(tmp, 'remote.git');
  fs.mkdirSync(path.join(seed, '.swarm/projects/p/tasks'), { recursive: true });
  fs.writeFileSync(path.join(seed, '.swarm/projects/p/project.json'), JSON.stringify({ name: 'P', verify: [{ name: 'check', run: 'test -f ok' }] }));
  fs.writeFileSync(path.join(seed, '.swarm/projects/p/tasks/t.md'), '---\ntitle: T\n---\nB\n');
  fs.writeFileSync(path.join(seed, 'ok'), '');
  sh(['init', '-q', '-b', 'main'], seed);
  sh(['add', '-A'], seed);
  sh(['commit', '-qm', 'seed'], seed);
  sh(['clone', '-q', '--bare', seed, remote], tmp);
  const repo = resolveRepo(remote);
  const ctx = { repo, mirror: await syncMirror(repo) };
  const r = { project: ctx.mirror.projects[0], task: ctx.mirror.projects[0].tasks[0] };
  assert.equal(await verifyMerged(ctx, r, 'none'), null);
  // Another change lands and breaks the check: the next look at the branch must say so.
  sh(['rm', '-q', 'ok'], seed);
  sh(['commit', '-qm', 'break'], seed);
  sh(['push', '-q', remote, 'main'], seed);
  assert.match(await verifyMerged(ctx, r, 'none'), /check/);
  // The project renames its check. A submission built before that carries the old step, and it is
  // the branch's own step that runs: no false alarm.
  fs.writeFileSync(path.join(seed, 'fine'), '');
  fs.writeFileSync(path.join(seed, '.swarm/projects/p/project.json'), JSON.stringify({ name: 'P', verify: [{ name: 'check', run: 'test -f fine' }] }));
  sh(['add', '-A'], seed);
  sh(['commit', '-qm', 'rename the check'], seed);
  sh(['push', '-q', remote, 'main'], seed);
  assert.equal(await verifyMerged(ctx, r, 'none'), null);

  // A default branch whose name git would read as an option is refused before any command gets it.
  sh(['update-ref', 'refs/heads/--upload-pack=x', 'HEAD'], remote);
  sh(['symbolic-ref', 'HEAD', 'refs/heads/--upload-pack=x'], remote);
  await assert.rejects(syncMirror(repo), /default branch has a name Swarm does not accept/);
});
