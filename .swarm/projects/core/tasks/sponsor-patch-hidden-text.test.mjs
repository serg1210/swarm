import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { baseFiles, buildCandidate } from '../../../../src/sponsor-tree.mjs';
import { detectVerify } from '../../../../src/sponsor.mjs';

const old = {
  'go.mod': 'module test\n',
  'src/app.go': 'package app\n',
  'src/bom.go': '\ufeffpackage bom\n',
  'src/bidi.go': 'package bidi // \u202e\n',
};

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sponsor-hidden-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const root = path.join(dir, 'source'), db = path.join(dir, 'objects');
  const git = (...args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'user.email=test@example.org', '-c', 'user.name=Test', ...args],
    { cwd: root, env: { PATH: process.env.PATH, HOME: dir, GIT_CONFIG_NOSYSTEM: '1' }, encoding: 'utf8' }).trim();
  fs.mkdirSync(path.join(root, 'src'), { recursive: true });
  for (const [file, body] of Object.entries(old)) fs.writeFileSync(path.join(root, file), body);
  git('init', '--quiet', '--template=');
  git('add', '.');
  git('commit', '-qm', 'Base');
  git('clone', '-q', '--bare', '--no-hardlinks', '--template=', root, db);
  const plan = { base: git('rev-parse', 'HEAD'), paths: ['src/app.go', 'src/bom.go', 'src/bidi.go', 'src/new.go'] };
  const auth = { tree: git('rev-parse', 'HEAD^{tree}'), checks: detectVerify(old) };
  return { db, plan, auth, submit: (file, content) => buildCandidate(db, plan, auth, [{ path: file, content }]) };
}
const code = (ch) => 'U+' + ch.codePointAt(0).toString(16);

test('hidden characters the base file does not have are refused', (t) => {
  const { submit } = fixture(t);
  for (const ch of ['\u200b', '\u2060', '\ufeff', '\u00ad', '\u{e0061}']) {
    for (const file of ['src/app.go', 'src/new.go']) {
      assert.throws(() => submit(file, 'package app\n// admin' + ch + '\n'), /hidden/i, file + ' ' + code(ch));
    }
  }
  assert.throws(() => submit('src/bom.go', '\ufeffpackage bom\n// admin\u200b\n'), /hidden/i, 'another hidden character than the base has');
});

test('a file keeps the hidden characters it already has', (t) => {
  const { submit } = fixture(t);
  const { changed, patch } = submit('src/bom.go', '\ufeffpackage bom\n// edited\n');
  assert.deepEqual(changed, ['src/bom.go']);
  assert.ok(patch.toString('utf8').includes('+// edited'));
});

test('emoji, joined scripts and ordinary text are still accepted', (t) => {
  const { submit } = fixture(t);
  for (const text of ['\u{1f469}\u200d\u{1f4bb}', '\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645', '\u00fcnicode\ttab']) {
    assert.deepEqual(submit('src/app.go', 'package app\n// ' + text + '\n').changed, ['src/app.go']);
  }
});

test('bidirectional and control characters stay refused, and base files stay readable', (t) => {
  const { db, plan, auth, submit } = fixture(t);
  assert.throws(() => submit('src/app.go', 'package app // \u202e\n'));
  assert.throws(() => submit('src/bidi.go', 'package bidi // \u202e\n// edited\n'));
  assert.throws(() => submit('src/app.go', 'package app // \u001b[2J\n'));
  assert.deepEqual(baseFiles(db, plan, auth).map((f) => f.content), [old['src/app.go'], old['src/bom.go'], old['src/bidi.go'], null]);
});
