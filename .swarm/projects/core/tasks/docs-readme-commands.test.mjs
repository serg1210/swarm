import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { BOOST_MAX_USD, BOOST_MIN_USD } from '../../../../src/boost.mjs';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
const table = (/^## Commands\n([\s\S]*?)(?=^## )/m.exec(readme)?.[1] ?? '').split('\n').filter((line) => line.startsWith('|'));

// The help text is the truth: it is what the reader's own copy of the CLI answers.
const home = path.join(os.tmpdir(), 'swarm-docs-readme-commands-unused');
const { stdout: help, status } = spawnSync(process.execPath, [path.join(root, 'bin', 'swarm.mjs'), '--help'],
  { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1', SWARM_NO_AUTO_UPDATE: '1', SWARM_HOME: home } });
const listed = new Set([...help.matchAll(/^ +swarm ([a-z][a-z-]*)/gm)].map((m) => m[1]));
const named = (text) => new Set([...text.matchAll(/`swarm ([a-z][a-z-]*)/g)].map((m) => m[1]));
const rowsFor = (command) => table.filter((row) => named(row).has(command)).join('\n');

test('the help lists the commands', () => {
  assert.equal(status, 0);
  for (const command of ['run', 'boost', 'task', 'merge']) assert.ok(listed.has(command), `help no longer lists ${command}`);
});

test('the command table names every command the help lists', () => {
  assert.ok(table.length > 2, 'README.md needs a table under "## Commands"');
  const documented = named(table.join('\n'));
  assert.deepEqual([...listed].filter((command) => !documented.has(command)), []);
});

test('the README names no command, and the table no option, that the help does not list', () => {
  assert.deepEqual([...named(readme)].filter((command) => !listed.has(command)), []);
  const known = new Set([...help.matchAll(/--([a-z][a-z-]*)/g)].map((m) => m[1]));
  const options = new Set([...table.join('\n').matchAll(/(?<![\w-])--([a-z][a-z-]*)/g)].map((m) => m[1]));
  assert.deepEqual([...options].filter((option) => !known.has(option)), []);
});

test('the boost row gives both limits and the option without one', () => {
  const row = rowsFor('boost');
  for (const text of [`$${BOOST_MIN_USD}`, `$${BOOST_MAX_USD}`, '--unlimited']) assert.ok(row.includes(text), `the boost row does not mention ${text}`);
});

test('the task row names every action the help lists', () => {
  const row = rowsFor('task');
  const actions = [...help.matchAll(/^ +swarm task ([a-z]+)/gm)].map((m) => m[1]);
  assert.ok(actions.length > 1);
  for (const action of actions) assert.match(row, new RegExp(`\\b${action}\\b`), `the swarm task row does not name ${action}`);
});

test('rows that were right keep their links', () => {
  for (const link of ['docs/FORECAST.md', 'docs/SPONSOR-WORK.md', 'docs/ADOPTING.md#open-a-setup-pull-request', 'docs/FIRST-CONTRIBUTION.md#one-click-from-the-project-page']) {
    assert.ok(table.join('\n').includes(`](${link})`), `the table lost its link to ${link}`);
  }
});
