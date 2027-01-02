import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// Between releases the snapshot may intentionally lag main. On release PRs
// Swarm CI supplies the trusted base object ID in a full checkout.
test('a plugin version bump ships the generated CLI snapshot', t => {
  const cwd = new URL('../', import.meta.url);
  const base = process.env.BASE_SHA;
  const manifest = 'plugin/skills/swarm/scripts/swarm/package.json';
  const version = JSON.parse(readFileSync(new URL(manifest, cwd))).version;
  for (const file of ['package.json', 'plugin/.claude-plugin/plugin.json']) {
    assert.equal(JSON.parse(readFileSync(new URL(file, cwd))).version, version);
  }
  if (!base) return t.diagnostic('No PR base. Checked release manifest parity only.');
  assert.match(base, /^[0-9a-f]{40}$/);
  const prior = JSON.parse(execFileSync('git', ['show', base + ':' + manifest], { cwd })).version;
  if (version !== prior) execFileSync(process.execPath, ['scripts/build-plugin.mjs', '--check'], { cwd });
});
