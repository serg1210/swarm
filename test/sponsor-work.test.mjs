import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { readSponsorCandidate, startSponsorWork, sponsorWork } from '../src/sponsor-work.mjs';
import { signDoc, verifyDoc } from '../src/identity.mjs';
import { sha256 } from '../src/util.mjs';
import { localFixture } from './sponsor-fixture.mjs';

const changes = [{ path: 'src/app_test.go', content: 'package app\n// test\n' }];
const request = (session, action = 'finish') => ({ session, action, ...(action === 'finish' ? { changes } : {}) });
const work = (f, ...parts) => path.join(f.directory, 'work', ...parts);
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

test('a volunteer can approve one issue, resume it, verify a patch and recover a lost response locally', async (t) => {
  const f = localFixture(t);
  const runs = [];
  const options = { ...f, verify: async (project, task, opts) => {
    runs.push([project.verify[0].name, fs.existsSync(path.join(opts.workDir, 'src/app_test.go'))]);
    return f.verify(project, task, opts);
  } };
  const opened = await startSponsorWork(f.plan, options);
  const { session } = opened;
  assert.equal(opened.description, f.plan.description);
  assert.equal(opened.author, 'reporter');
  assert.deepEqual(opened.files.map((file) => file.path), f.plan.paths);
  assert.doesNotMatch(JSON.stringify(opened), /Untrusted report|Private to the sandbox|privateKey/);
  assert.deepEqual(await sponsorWork(request(session, 'read'), options), opened);
  await assert.rejects(sponsorWork({ session, action: 'finish', changes: [{ path: 'other.txt', content: 'No' }] }, options), /approved/);
  const result = await sponsorWork(request(session), options);
  assert.equal(result.status, 'verified');
  assert.deepEqual(await sponsorWork(request(session), options), result);
  assert.deepEqual(runs, [['cargo', false], ['go', false], ['cargo', true], ['go', true]]);
  const doc = readSponsorCandidate(session, options);
  assert.equal(verifyDoc(doc).ok, true);
  assert.equal(doc.kind, 'sponsor-candidate');
  assert.equal(doc.localOnly, true);
  assert.equal(doc.baseTree, f.auth.tree);
  assert.deepEqual(doc.plan, f.plan);
  assert.equal(doc.tree, result.candidate);
  assert.equal(doc.patchSha256, sha256(doc.patch));
  assert.deepEqual(doc.changed, ['src/app_test.go']);
  assert.equal(doc.baseline.length, 2);
  assert.equal(doc.checks.length, 2);
  assert.ok(!fs.existsSync(work(f, session, 'objects.git')));
  assert.ok(!fs.existsSync(work(f, 'issue-7')));
  assert.deepEqual(fs.readdirSync(f.home).sort(), ['source', 'sponsored']);
  assert.equal(f.git('status', '--porcelain'), '');
  fs.writeFileSync(path.join(f.home, 'identity.json'), JSON.stringify(f.identity));
  const env = { PATH: process.env.PATH, HOME: f.home, SWARM_HOME: f.home };
  const cli = (...extra) => execFileSync(process.execPath, ['bin/swarm.mjs', 'sponsor-work', 'patch', '--session', session, ...extra],
    { env, encoding: 'utf8', stdio: 'pipe' });
  assert.equal(cli(), doc.patch);
  assert.deepEqual(JSON.parse(cli('--json')), doc);
  fs.writeFileSync(work(f, session, 'candidate.json'), JSON.stringify({ ...doc, patch: 'altered' }));
  assert.throws(() => readSponsorCandidate(session, options), /signature/);
  assert.throws(() => cli(), /signature/);
});

test('exclusive local claims and finish locks prevent double work', async (t) => {
  const f = localFixture(t);
  const starts = await Promise.allSettled([startSponsorWork(f.plan, f), startSponsorWork(f.plan, f)]);
  assert.equal(starts.filter((r) => r.status === 'fulfilled').length, 1);
  assert.match(starts.find((r) => r.status === 'rejected').reason.message, /local claim/);
  const { session } = starts.find((r) => r.status === 'fulfilled').value;
  const finishes = await Promise.allSettled([sponsorWork(request(session), f), sponsorWork(request(session), f)]);
  assert.equal(finishes.filter((r) => r.status === 'fulfilled').length, 1);
  assert.match(finishes.find((r) => r.status === 'rejected').reason.message, /busy/);
  const next = await startSponsorWork(f.plan, f);
  await sponsorWork(request(session), f);
  assert.equal(fs.readFileSync(work(f, 'issue-7'), 'utf8'), next.session);
  await sponsorWork(request(next.session, 'abandon'), f);
  assert.ok(!fs.existsSync(work(f, 'issue-7')));
});

test('failed baseline exposes nothing and three failed candidate checks release the claim', async (t) => {
  const f = localFixture(t);
  const broken = { ...f, verify: async () => ({ ok: false, results: [{ exit: 1 }] }) };
  await assert.rejects(startSponsorWork(f.plan, broken), /Sandbox check failed/);
  assert.deepEqual(fs.readdirSync(work(f)), []);
  const { session } = await startSponsorWork(f.plan, f);
  for (let left = 2; left >= 0; left--) {
    await assert.rejects(sponsorWork(request(session), broken), new RegExp('Attempts left: ' + left));
  }
  assert.equal((await sponsorWork(request(session), f)).status, 'abandoned');
  assert.ok(!fs.existsSync(work(f, 'issue-7')));
  assert.ok(!fs.existsSync(work(f, session, 'candidate.json')));
});

test('recheck eligibility after verification, before signing, and support offline abandonment', async (t) => {
  const f = localFixture(t);
  const { session } = await startSponsorWork(f.plan, f);
  const revoke = async (project) => {
    f.preview.project.tasks = [];
    return f.verify(project);
  };
  await assert.rejects(sponsorWork(request(session), { ...f, verify: revoke }), /eligible/);
  await assert.rejects(sponsorWork(request(session, 'read'), f), /eligible/);
  assert.ok(!fs.existsSync(work(f, session, 'candidate.json')));
  const closed = await sponsorWork(request(session, 'abandon'), { ...f, discover: () => assert.fail('network') });
  assert.equal(closed.status, 'abandoned');
  assert.ok(!fs.existsSync(work(f, 'issue-7')));
});

test('tampered plans and expired sessions cannot expose files or produce candidates', async (t) => {
  const f = localFixture(t);
  const { session } = await startSponsorWork(f.plan, f);
  const file = work(f, session, 'session.json');
  const original = read(file);
  fs.writeFileSync(file, JSON.stringify({ ...original, plan: { ...f.plan, paths: ['other.txt'] } }));
  await assert.rejects(sponsorWork(request(session, 'read'), f), /signature/);
  fs.writeFileSync(file, JSON.stringify(signDoc({ ...original, expires: 1 }, f.identity)));
  await assert.rejects(sponsorWork(request(session), f), /expired/);
  await sponsorWork(request(session, 'abandon'), f);
  assert.ok(!fs.existsSync(work(f, session, 'candidate.json')));
});

test('the connector cannot start a session, change approval or reach native submission', async (t) => {
  const f = localFixture(t);
  fs.writeFileSync(path.join(f.home, 'identity.json'), JSON.stringify(f.identity));
  const { session } = await startSponsorWork(f.plan, f);
  const calls = [{ action: 'start', plan: f.plan }, { action: 'read', session, paths: ['other.txt'] },
    { action: 'read', session: '../test' }, { action: 'abandon', session }];
  const input = calls.map((args, id) => JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call',
    params: { name: 'swarm_sponsor_work', arguments: args } })).join('\n') + '\n';
  const env = { PATH: process.env.PATH, HOME: f.home, SWARM_HOME: f.home };
  const output = execFileSync(process.execPath, ['bin/swarm.mjs', 'mcp'], { env, input, encoding: 'utf8' });
  const replies = output.trim().split('\n').map((line) => JSON.parse(line).result);
  assert.deepEqual(replies.map((r) => r.isError), [true, true, true, false]);
  assert.equal(JSON.parse(replies.at(-1).content[0].text).status, 'abandoned');
  assert.ok(!fs.existsSync(work(f, 'issue-7')));
});

test('a crashed connector can resume without stealing a live operation', async (t) => {
  const f = localFixture(t);
  const { session } = await startSponsorWork(f.plan, f);
  const stale = execFileSync(process.execPath, ['-p', 'process.pid'], { encoding: 'utf8' }).trim();
  fs.mkdirSync(work(f, session, 'busy'));
  fs.writeFileSync(work(f, session, 'busy', stale + '-' + 'a'.repeat(32)), '');
  const opened = await sponsorWork(request(session, 'read'), f);
  assert.equal(opened.session, session);
  assert.equal(fs.existsSync(work(f, session, 'busy')), false);
  await sponsorWork(request(session, 'abandon'), f);
});

test('terminal control characters in submitted text are refused before an attempt is used', async (t) => {
  const f = localFixture(t);
  const { session } = await startSponsorWork(f.plan, f);
  const content = 'package app\n// \x1b]52;c;cHduZWQ=\x07\n';
  await assert.rejects(sponsorWork({ session, action: 'finish', changes: [{ path: 'src/app_test.go', content }] }, f),
    /control characters/);
  assert.equal((await sponsorWork(request(session, 'read'), f)).attemptsLeft, 3);
  await sponsorWork(request(session, 'abandon'), f);
});

test('an unknown session does not reveal the local Swarm folder', async (t) => {
  const f = localFixture(t);
  const error = await sponsorWork(request('sp-1-7-' + 'a'.repeat(32), 'read'), f).catch((err) => err);
  assert.equal(error.message, 'Unknown sponsored session.');
});

test('a failed recheck after the last attempt ends the session and releases the claim', async (t) => {
  const f = localFixture(t);
  const broken = { ...f, verify: async () => ({ ok: false, results: [{ exit: 1 }] }) };
  const { session } = await startSponsorWork(f.plan, f);
  await assert.rejects(sponsorWork(request(session), broken), /Attempts left: 2/);
  await assert.rejects(sponsorWork(request(session), broken), /Attempts left: 1/);
  const revoke = async (project) => {
    f.preview.project.tasks = [];
    return f.verify(project);
  };
  await assert.rejects(sponsorWork(request(session), { ...f, verify: revoke }), /eligible.*Attempts left: 0/s);
  assert.ok(!fs.existsSync(work(f, 'issue-7')));
  assert.equal(read(work(f, session, 'session.json')).status, 'abandoned');
});

test('a missing sandbox does not use up an attempt', async (t) => {
  const f = localFixture(t);
  const { session } = await startSponsorWork(f.plan, f);
  const missing = { ...f, verify: async () => { throw new Error('Failed to start docker: spawn docker ENOENT'); } };
  for (let i = 0; i < 4; i++) await assert.rejects(sponsorWork(request(session), missing), /^Error: Failed to start docker/);
  assert.equal((await sponsorWork(request(session, 'read'), f)).attemptsLeft, 3);
  assert.equal((await sponsorWork(request(session), f)).status, 'verified');
});

test('a lone carriage return or bidirectional control cannot hide submitted code', async (t) => {
  const f = localFixture(t);
  const { session } = await startSponsorWork(f.plan, f);
  const finish = (content) => sponsorWork({ session, action: 'finish', changes: [{ path: 'src/app_test.go', content }] }, f);
  await assert.rejects(finish('package app\nevil();\r// fine\n'), /control characters/);
  await assert.rejects(finish('package app\n// \u202e;)(live\n'), /bidirectional/);
  assert.equal((await sponsorWork(request(session, 'read'), f)).attemptsLeft, 3);
  assert.equal((await finish('package app\r\n// test\r\n')).status, 'verified');
});

test('approved base files may contain form feeds and bidirectional controls', async (t) => {
  const f = localFixture(t, { app: 'package app\n\f\n// \u202e note\n' });
  const opened = await startSponsorWork(f.plan, f);
  assert.equal(opened.files[0].content, 'package app\n\f\n// \u202e note\n');
  await sponsorWork(request(opened.session, 'abandon'), f);
});

test('session errors do not reveal the local Swarm folder', async (t) => {
  const f = localFixture(t);
  const { session } = await startSponsorWork(f.plan, f);
  fs.unlinkSync(work(f, 'issue-7'));
  const lost = await sponsorWork(request(session, 'read'), f).catch((err) => err);
  assert.ok(lost instanceof Error);
  assert.doesNotMatch(lost.message, new RegExp(f.home));
  if (process.getuid?.() !== 0) {
    fs.chmodSync(work(f, session), 0o500);
    const locked = await sponsorWork(request(session, 'read'), f).catch((err) => err);
    fs.chmodSync(work(f, session), 0o700);
    assert.equal(locked.code, 'EACCES');
    assert.doesNotMatch(locked.message, new RegExp(f.home));
  }
});
