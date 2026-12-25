import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const gtm = fileURLToPath(new URL('../../../../gtm/', import.meta.url));

/** Runs gtm/verify.mjs on a temporary copy of gtm after `change` has edited the copy. */
function run(t, change = () => {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-gaps-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const kit = path.join(tmp, 'gtm');
  fs.cpSync(gtm, kit, { recursive: true });
  change((...p) => path.join(kit, ...p));
  const res = spawnSync(process.execPath, [path.join(kit, 'verify.mjs')], { encoding: 'utf8' });
  const lines = (res.stdout + res.stderr).split('\n');
  return { status: res.status, lines, out: lines.join('\n'), fails: lines.filter((l) => l.startsWith('FAIL')) };
}
const hype = '---\nchannel: faq\ntitle: t\n---\nA revolutionary tool!\n';
const failsOn = (r, name) => {
  assert.equal(r.status, 1, `exit code with ${name}\n${r.out}`);
  assert.ok(r.fails.some((l) => l.includes(name)), `no FAIL line names ${name}\n${r.out}`);
};

test('the kit as it is passes, with one ok line per asset and the summary', (t) => {
  const r = run(t);
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(r.fails, []);
  const n = fs.readdirSync(path.join(gtm, 'assets'), { recursive: true }).filter((f) => String(f).endsWith('.md')).length;
  assert.equal(r.lines.filter((l) => l.startsWith('ok')).length, n);
  assert.match(r.out, new RegExp(`^${n}/${n} assets pass$`, 'm'));
});

test('an asset the checks would skip fails by name', (t) => {
  failsOn(run(t, (p) => fs.writeFileSync(p('assets', 'post.txt'), hype)), 'post.txt');
  failsOn(run(t, (p) => fs.writeFileSync(p('assets', 'NEWS.MD'), hype)), 'NEWS.MD');
  failsOn(run(t, (p) => {
    fs.mkdirSync(p('assets', 'launch'));
    fs.writeFileSync(p('assets', 'launch', 'thread.markdown'), hype);
  }), 'thread.markdown');
});

test('hidden files are ignored, and a folder is not an unchecked asset', (t) => {
  const r = run(t, (p) => {
    fs.writeFileSync(p('assets', '.DS_Store'), 'x');
    fs.mkdirSync(p('assets', 'launch'));
    fs.copyFileSync(p('assets', 'faq.md'), p('assets', 'launch', 'faq.md'));
  });
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(r.fails, []);
});

test('a channel with no rubric fails and names the missing file', (t) => {
  failsOn(run(t, (p) => fs.rmSync(p('rubrics', 'faq.md'))), 'rubrics/faq.md');
  failsOn(run(t, (p) => fs.rmSync(p('rubrics'), { recursive: true })), 'rubrics/faq.md');
});

test('a rubric with no channel fails by name', (t) => {
  failsOn(run(t, (p) => fs.copyFileSync(p('rubrics', 'faq.md'), p('rubrics', 'billboard.md'))), 'billboard.md');
});

test('a kit with no assets fails', (t) => {
  for (const change of [
    (p) => fs.rmSync(p('assets'), { recursive: true }),
    (p) => { fs.rmSync(p('assets'), { recursive: true }); fs.mkdirSync(p('assets')); },
  ]) {
    const r = run(t, change);
    assert.equal(r.status, 1, r.out);
    assert.ok(r.fails.length > 0, r.out);
  }
});

test('a channel waiting for its asset is mentioned but does not fail', (t) => {
  const r = run(t, (p) => {
    const spec = JSON.parse(fs.readFileSync(p('channels', 'faq.json'), 'utf8'));
    fs.writeFileSync(p('channels', 'billboard.json'), JSON.stringify({ ...spec, id: 'billboard' }));
    fs.copyFileSync(p('rubrics', 'faq.md'), p('rubrics', 'billboard.md'));
  });
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(r.fails, []);
  assert.ok(r.lines.some((l) => l.includes('billboard') && /\bno asset/i.test(l)), r.out);
});

test('an asset that breaks a check still fails with its problems', (t) => {
  const r = run(t, (p) => fs.writeFileSync(p('assets', 'post.md'), hype));
  failsOn(r, 'assets/post.md');
  assert.match(r.out, /revolutionary/);
});
