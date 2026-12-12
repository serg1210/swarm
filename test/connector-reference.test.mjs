import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handle } from '../src/mcp.mjs';

test('connector reference covers every advertised tool and its required arguments', async () => {
  const { result } = await handle({ id: 1, method: 'tools/list' });
  const doc = readFileSync(new URL('../docs/CONNECTOR.md', import.meta.url), 'utf8');
  const documented = new Map();
  for (const [, name, args] of doc.matchAll(/^\|\s*`(swarm_\w+)`\s*\|([^|]+)\|/gm)) {
    assert.ok(!documented.has(name), 'Duplicate tool in connector reference: ' + name);
    documented.set(name, args.trim() === 'None' ? [] : args.split(',').map((key) => key.trim().replaceAll('`', '')).sort());
  }
  assert.deepEqual([...documented.keys()].sort(), result.tools.map((tool) => tool.name).sort());
  for (const { name, inputSchema } of result.tools) {
    assert.deepEqual(documented.get(name), [...inputSchema.required].sort(), name + ' required arguments');
  }
});
