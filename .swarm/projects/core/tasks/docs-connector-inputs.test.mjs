import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { TOOLS } from '../../../../src/mcp.mjs';
import { guidedNames } from '../../../../src/runners/index.mjs';
import { maxRejections } from '../../../../src/quorum.mjs';
import { openTasks } from '../../../../src/worker.mjs';

const doc = fs.readFileSync(new URL('../../../../docs/CONNECTOR.md', import.meta.url), 'utf8');
const section = (title) => doc.split(/^## /m).find((part) => part.split('\n')[0].trim() === title) ?? '';
const rows = new Map([...doc.matchAll(/^\|\s*`(swarm_\w+)`\s*\|([^|]*)\|(.*)\|\s*$/gm)].map(([, name, required, text]) => [name, { required, text }]));
const tool = (name) => TOOLS.find((t) => t.name === name);

test('every tool keeps its row and its required arguments', () => {
  assert.deepEqual([...rows.keys()].sort(), TOOLS.map((t) => t.name).sort());
  for (const { name, inputSchema } of TOOLS) {
    const documented = [...rows.get(name).required.matchAll(/`(\w+)`/g)].map((m) => m[1]).sort();
    assert.deepEqual(documented, [...inputSchema.required].sort(), name);
  }
});

test('every input of every tool is named on the page', () => {
  const named = new Set([...doc.matchAll(/`"?([a-z_]+)"?(?:: [^`]*)?`/g)].map((m) => m[1]));
  const missing = TOOLS.flatMap((t) => Object.keys(t.inputSchema.properties).filter((key) => !named.has(key)).map((key) => `${t.name}.${key}`));
  assert.deepEqual(missing, []);
});

test('the boost budget is given with both of its limits', () => {
  const { minimum, maximum } = tool('swarm_donate').inputSchema.properties.boost_usd;
  const text = doc.split(/^(?=[-|] )/m).filter((part) => part.includes('`boost_usd`')).join(' ');
  for (const limit of [minimum, maximum]) assert.ok(text.includes(`$${limit}`), `boost_usd does not mention $${limit}`);
});

test('delegate mode names every agent CLI a volunteer is offered', () => {
  const text = section('Delegate mode').toLowerCase();
  assert.deepEqual(guidedNames.filter((name) => !text.includes(name)), []);
});

test('the swarm_tasks row names the states a task can be shown in', () => {
  const task = (id, extra) => ({ id, ref: `demo/${id}`, status: 'ready', after: [], ...extra });
  const project = { id: 'demo', replication: 1, review: {}, tasks: [task('a'), task('b'), task('c'), task('d'), task('e', { after: ['a'] }), task('f', { status: 'draft' })] };
  const shown = openTasks([project], path.join(os.tmpdir(), 'swarm-docs-connector-none'), new Map([['demo/b', [{}]]]),
    { unpublished: new Set(['demo/c']), rejected: new Map([['demo/d', maxRejections(project)]]) }).map((row) => row.state);
  assert.deepEqual(shown, ['open', 'claimed', 'unpublished', 'stuck', 'blocked', 'draft']);
  const { text } = rows.get('swarm_tasks');
  assert.deepEqual([...shown, 'done', 'parked'].filter((state) => !new RegExp(`\\b${state}\\b`, 'i').test(text)), []);
});

test('the swarm_maintain row names the setting that allows self-approval', () => {
  assert.match(tool('swarm_maintain').description, /review\.ownerMayApprove/);
  const { text } = rows.get('swarm_maintain');
  assert.match(text, /`review\.ownerMayApprove`/);
  assert.match(text, /push access/);
});
