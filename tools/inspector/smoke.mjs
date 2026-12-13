import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkChoice, checkTools, isolated, launchers, result } from './contract.mjs';

const inspector = fileURLToPath(new URL('./node_modules/.bin/mcp-inspector', import.meta.url));
for (const entry of launchers) {
  isolated(entry, (path, options) => {
    // Swarm implements the initialize handshake through MCP 2025-11-25.
    const run = (...args) => result(execFileSync(process.execPath, [
      inspector, '--cli', 'node', path, 'mcp', '--protocol-era', 'legacy', '--format', 'json', '--method', ...args,
    ], options));
    const count = checkTools(run('tools/list'));
    checkChoice(run('tools/call', '--tool-name', 'swarm_choose'));
    console.log(entry + ' passed MCP Inspector with ' + count + ' tools and default project selection');
  });
}
