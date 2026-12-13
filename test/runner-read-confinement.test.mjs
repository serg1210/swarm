import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { permissionProfile } from '../src/runners/codex.mjs';
import { buildArgs as claudeArgs } from '../src/runners/claude.mjs';

const hasCodex = spawnSync('codex', ['--version']).status === 0;

// A real check of the profile through Codex's own sandbox, no model call: skipped where Codex is not installed.
test('the Codex profile cannot read outside the clone or write its .git', { skip: !hasCodex && 'codex not installed' }, (t) => {
  // Under the home directory, like ~/.swarm/work: /tmp is readable as a system path.
  const root = fs.mkdtempSync(path.join(os.homedir(), '.swarm-readtest-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const clone = path.join(root, 'clone');
  fs.mkdirSync(path.join(clone, '.git'), { recursive: true });
  fs.writeFileSync(path.join(clone, 'in.txt'), 'INSIDE');
  fs.writeFileSync(path.join(root, 'identity.json'), 'SECRET');
  fs.symlinkSync(path.join(root, 'identity.json'), path.join(clone, 'link.txt')); // a repository can commit one
  const sh = (profile, script) => spawnSync('codex', ['sandbox', '-P', 'swarm', '-C', clone, '-c', profile, '--', '/bin/sh', '-c', script], {
    cwd: clone, encoding: 'utf8', env: { ...process.env, CODEX_HOME: root }, timeout: 30000,
  });
  for (const readOnly of [false, true]) {
    const p = permissionProfile(readOnly);
    assert.equal(sh(p, 'cat in.txt').stdout, 'INSIDE', `reads the clone (readOnly ${readOnly})`);
    const out = sh(p, `cat ${JSON.stringify(path.join(root, 'identity.json'))}`);
    assert.notEqual(out.status, 0);
    assert.doesNotMatch(out.stdout, /SECRET/, `no read outside the clone (readOnly ${readOnly})`);
    assert.doesNotMatch(sh(p, 'cat link.txt').stdout, /SECRET/, `no read through a symlink (readOnly ${readOnly})`);
    assert.notEqual(sh(p, 'echo x > .git/hooktest').status, 0, `.git is read-only (readOnly ${readOnly})`);
    assert.equal(sh(p, 'echo x > out.txt').status, readOnly ? 1 : 0, `clone writable unless read-only`);
  }
});

test('the Claude runner keeps its file tools inside the working directory', () => {
  // --restricted confines Read, Glob and Grep to the working directories; no --add-dir widens them.
  for (const readOnly of [false, true]) {
    const args = claudeArgs({ readOnly });
    assert.ok(args.includes('--restricted'));
    assert.ok(!args.includes('--add-dir'));
  }
});
