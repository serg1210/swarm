import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { removeTree } from '../src/util.mjs';

const util = new URL('../src/util.mjs', import.meta.url).href;

test('making a read-only tree removable never changes a directory a symlink points to', () => {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-rt-')));
  const outside = path.join(base, 'outside');
  const tree = path.join(base, 'tree');
  const locked = path.join(tree, 'locked');
  try {
    fs.mkdirSync(outside);
    fs.writeFileSync(path.join(outside, 'keep'), 'x');
    fs.chmodSync(outside, 0o555);
    fs.mkdirSync(locked, { recursive: true });
    fs.writeFileSync(path.join(locked, 'f'), 'x');
    fs.symlinkSync(outside, path.join(locked, 'link'));
    fs.symlinkSync(outside, path.join(tree, 'top-link'));
    fs.chmodSync(locked, 0o500);
    removeTree(tree);
    assert.equal(fs.existsSync(tree), false);
    assert.equal(fs.statSync(outside).mode & 0o777, 0o555);
    assert.equal(fs.readFileSync(path.join(outside, 'keep'), 'utf8'), 'x');
  } finally {
    fs.chmodSync(outside, 0o755);
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('removeTree refuses paths outside Swarm home and the temp folder, the roots and home', () => {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-rt-')));
  const swarm = path.join(base, 'swarm'), tmp = path.join(base, 'tmp'), home = path.join(tmp, 'home');
  const outside = path.join(base, 'outside'), work = path.join(swarm, 'work', 'x');
  for (const d of [home, outside, work]) fs.mkdirSync(d, { recursive: true });
  try {
    // A child process, so the roots are test folders: a broken guard cannot reach real ones.
    const script = `import { removeTree, setProgressSink } from ${JSON.stringify(util)};
      const warnings = []; setProgressSink((m) => warnings.push(m));
      for (const p of process.argv.slice(1)) removeTree(p);
      console.log(JSON.stringify(warnings));`;
    const out = execFileSync(process.execPath, ['--input-type=module', '-e', script,
      swarm, tmp, home, outside, path.join(swarm, '..', 'outside'), work], {
      env: { ...process.env, SWARM_HOME: swarm, TMPDIR: tmp, HOME: home, NO_COLOR: '1' }, encoding: 'utf8',
    });
    const warnings = JSON.parse(out);
    assert.equal(warnings.filter((w) => /Refusing to remove/.test(w)).length, 5);
    for (const d of [swarm, tmp, home, outside]) assert.ok(fs.existsSync(d), d);
    assert.equal(fs.existsSync(work), false);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});
