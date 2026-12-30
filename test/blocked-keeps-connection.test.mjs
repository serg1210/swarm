import test from 'node:test';
import assert from 'node:assert/strict';
import { contribute, pairedLauncher } from '../site/join-project.mjs';

const choice = { repo: 'org/app', ref: 'core/a', runner: 'codex' };
const secret = '=53001.' + 'b'.repeat(64);
const refused = () => { throw new TypeError('Failed to fetch'); };
const accepted = () => ({ status: 202, json: async () => ({ login: 'sam' }) });

/** Click once per answer. Returns each result and how often the connection was dropped. */
async function clicks(kind, ...answers) {
  let gone = 0;
  const launch = pairedLauncher(kind + secret, async () => answers.shift()(), () => {}, () => gone++);
  const states = [];
  while (answers.length) states.push((await contribute(choice, [{ ...choice, state: 'open' }], true, launch)).state);
  return { states, gone };
}

test('a refused request keeps a connected computer, and the next click starts', async () => {
  assert.deepEqual(await clicks('#device', refused, accepted), { states: ['fallback', 'sent'], gone: 0 });
});

test('a connected computer that says its link expired still ends the connection', async () => {
  assert.deepEqual(await clicks('#device', refused, () => ({ status: 410 })), { states: ['fallback', 'fallback'], gone: 1 });
});

test('a refused request still ends a one-task link', async () => {
  assert.deepEqual(await clicks('#pair', refused), { states: ['fallback'], gone: 1 });
});
