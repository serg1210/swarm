import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const launchers = ['bin/swarm.mjs', 'plugin/skills/swarm/scripts/swarm/cli/swarm.mjs'];

// Never let an installed release, saved project choice or login affect this probe.
export function isolated(entry, check) {
  const home = mkdtempSync(join(tmpdir(), 'swarm-inspector-'));
  try {
    const env = {
      HOME: home, SWARM_HOME: join(home, '.swarm'), PATH: dirname(process.execPath),
      MCP_INSPECTOR_SECRET_STORE: 'file',
    };
    const path = fileURLToPath(new URL('../../' + entry, import.meta.url));
    return check(path, { cwd: home, env, timeout: 30_000, killSignal: 'SIGKILL', encoding: 'utf8' });
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

export function result(stdout) {
  const envelope = JSON.parse(stdout);
  assert(!Object.hasOwn(envelope, 'error') && envelope.result, 'Expected a successful Inspector JSON result');
  return envelope.result;
}

export function checkTools({ tools }) {
  assert(Array.isArray(tools));
  const names = new Set();
  for (const tool of tools) {
    assert.match(tool.name, /^swarm_[a-z0-9_]+$/);
    assert(!names.has(tool.name), 'Duplicate tool name');
    names.add(tool.name);
    assert.equal(tool.inputSchema?.type, 'object', tool.name + ' needs an object input schema');
  }
  for (const name of ['swarm_status', 'swarm_choose', 'swarm_begin', 'swarm_finish', 'swarm_project', 'swarm_job']) {
    assert(names.has(name), 'Missing ' + name);
  }
  return names.size;
}

export function checkChoice({ isError = false, content }) {
  assert.equal(isError, false);
  assert(Array.isArray(content) && content[0]?.type === 'text');
  const choice = JSON.parse(content[0].text);
  assert.deepEqual(choice.chosenProjects, []);
  assert.equal(choice.default, 'serg1210/swarm');
}
