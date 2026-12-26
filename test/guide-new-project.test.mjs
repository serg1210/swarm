import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (name) => readFileSync(new URL('../docs/' + name, import.meta.url), 'utf8').replace(/\s+/g, ' ');
const guide = read('PROJECT-GUIDE.md');
const between = (text, from, to) => {
  const start = text.indexOf(from);
  const end = text.indexOf(to, start);
  assert.ok(start >= 0 && end > start, from);
  return text.slice(start, end);
};
const entry = between(guide, '- **New project.**', '- **Already serving contributors.**');
const step = between(guide, '2. **Prepare the repository.**', '3. **Review and activate.**');
const commands = (text) => [...text.matchAll(/`swarm adopt owner\/name (--[a-z-]+)`/g)].map((m) => m[1]);

test('the guide sends a new project through setup before its project file is committed', () => {
  assert.deepEqual(commands(entry), ['--open-pr']);
  assert.match(entry, /before you commit any file under `\.swarm\/projects`/);
  assert.match(entry, /refuses a repository that already has a project/);
});

test('publishing opens the setup pull request, then requires the checks after the merge', () => {
  assert.deepEqual(commands(step), ['--open-pr', '--require-checks']);
  assert.match(step, /After you merge it, run `swarm adopt owner\/name --require-checks`/);
  assert.match(step, /already has a project, add the workflows by hand/);
  assert.match(step, /\(ADOPTING\.md#give-contributors-a-starting-point\)/);
});

test('the setup commands in the guide exist in the CLI and in the linked section', () => {
  assert.match(entry + step, /\(ADOPTING\.md#open-a-setup-pull-request\)/);
  const section = between(read('ADOPTING.md'), '### Open a setup pull request', '### Give contributors a starting point');
  const help = execFileSync(process.execPath, [fileURLToPath(new URL('../bin/swarm.mjs', import.meta.url)), 'help'],
    { encoding: 'utf8', env: { ...process.env, SWARM_NO_AUTO_UPDATE: '1' } });
  for (const flag of new Set(commands(entry + step))) {
    assert.ok(section.includes('swarm adopt owner/name ' + flag), flag);
    assert.ok(help.includes('swarm adopt <repo> ' + flag), flag);
  }
});
