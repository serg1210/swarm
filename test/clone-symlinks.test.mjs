import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-links-'));
process.env.SWARM_HOME = path.join(home, 'swarm');
const { linksOutside, makeWorkDir } = await import('../src/repo.mjs');

const git = (cwd, ...args) => assert.equal(spawnSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...args], { cwd }).status, 0, args.join(' '));

test('a clone with a symlink out of it is refused before any agent runs', async (t) => {
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const src = path.join(home, 'src');
  fs.mkdirSync(path.join(src, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(src, 'README'), 'hi');
  fs.writeFileSync(path.join(home, 'id_ed25519'), 'SECRET');
  fs.symlinkSync('../README', path.join(src, 'docs', 'readme')); // inside: fine
  fs.symlinkSync('docs', path.join(src, 'docs-alias')); // inside: fine
  git(src, 'init', '-q');
  git(src, 'add', '-A');
  git(src, 'commit', '-qm', 'clean');
  const head = () => spawnSync('git', ['rev-parse', 'HEAD'], { cwd: src, encoding: 'utf8' }).stdout.trim();
  const clean = head();
  const repo = { slug: 'test', url: src };
  const ok = await makeWorkDir(repo, { dir: src }, { name: 'clean', commit: clean });
  assert.deepEqual(await linksOutside(ok), []);

  fs.symlinkSync(path.join(home, 'id_ed25519'), path.join(src, 'notes')); // absolute, out
  fs.symlinkSync('../../id_ed25519', path.join(src, 'docs', 'key')); // relative, out
  fs.symlinkSync('..', path.join(src, 'up')); // a directory out
  fs.symlinkSync('../nowhere/x', path.join(src, 'dangling')); // missing, but a write would land out
  git(src, 'add', '-A');
  git(src, 'commit', '-qm', 'links');
  const bad = head();
  await assert.rejects(makeWorkDir(repo, { dir: src }, { name: 'bad', commit: bad }), (e) => {
    for (const f of ['notes', 'docs/key', 'up', 'dangling']) assert.ok(e.message.includes(`\`${f}\``), f);
    assert.ok(!e.message.includes('docs/readme') && !e.message.includes('docs-alias'));
    return /symlinks pointing outside the clone/.test(e.message);
  });
  const left = fs.readdirSync(path.join(process.env.SWARM_HOME, 'work', 'test'));
  assert.deepEqual(left.filter((d) => d.startsWith('bad-')), [], 'the refused clone is removed');
});
