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
test('the Codex profile reads and writes only the clone and its temp directory', { skip: !hasCodex && 'codex not installed' }, (t) => {
  // Under the home directory, like ~/.swarm/work.
  const root = fs.mkdtempSync(path.join(os.homedir(), '.swarm-readtest-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const clone = path.join(root, 'work', 'task');
  fs.mkdirSync(path.join(clone, '.git'), { recursive: true });
  fs.writeFileSync(path.join(clone, 'in.txt'), 'INSIDE');
  fs.writeFileSync(path.join(clone, 'tmp.test.mjs'), "import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; fs.writeFileSync(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'x-')), 'f'), '1');");
  fs.writeFileSync(path.join(root, 'identity.json'), 'SECRET');
  fs.symlinkSync(path.join(root, 'identity.json'), path.join(clone, 'link.txt'));
  const tmpDir = fs.mkdtempSync(`${clone}-tmp-`);
  const codexHome = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-codex-home-'));
  t.after(() => fs.rmSync(codexHome, { recursive: true, force: true }));
  const sh = (profile, script) => spawnSync('codex', ['sandbox', '-P', 'swarm', '-C', clone, '-c', profile, '--', '/bin/sh', '-c', script], {
    cwd: clone, encoding: 'utf8', timeout: 60000,
    env: { ...process.env, CODEX_HOME: codexHome, TMPDIR: tmpDir, TMP: tmpDir, TEMP: tmpDir },
  });
  for (const readOnly of [false, true]) {
    const p = permissionProfile({ cwd: clone, tmpDir, readOnly });
    const what = `(readOnly ${readOnly})`;
    const inside = sh(p, 'cat in.txt');
    assert.equal(inside.stdout, 'INSIDE', `reads the clone ${what}: ${inside.stderr}`);
    for (const outside of [path.join(root, 'identity.json'), 'link.txt']) {
      const out = sh(p, `cat ${JSON.stringify(outside)}`);
      assert.ok(out.status !== 0 && !/SECRET/.test(out.stdout), `cannot read ${outside} ${what}`);
    }
    assert.notEqual(sh(p, `echo x > ${JSON.stringify(path.join(root, 'w.txt'))}`).status, 0, `no write beside the clone ${what}`);
    assert.notEqual(sh(p, 'echo x > .git/hooktest').status, 0, `.git is read-only ${what}`);
    assert.equal(sh(p, 'echo x > out.txt').status, readOnly ? 1 : 0, `clone writable unless read-only ${what}`);
    const node = sh(p, `${JSON.stringify(process.execPath)} tmp.test.mjs`);
    assert.equal(node.status, 0, `node can make temp files in $TMPDIR ${what}: ${node.stderr}`);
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
