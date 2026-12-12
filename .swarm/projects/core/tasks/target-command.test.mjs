import test from 'node:test';
import assert from 'node:assert/strict';

test("Point Claude Code and Codex previews at the selected repository", async () => {
  const api = await import('../../../../site/target-command.mjs');
  const target={repo:'org/Widget.js',ref:'core/fix',runner:'codex'};
  for(const runner of ['codex','claude']) assert.equal(api.targetCommand({...target,runner}),'npx github:serg1210/swarm first --repo org/Widget.js --task core/fix');
  for(const bad of [{repo:'org/name;ls'},{repo:'--help/x'},{repo:'evil/x/y'},{ref:'core/a --start'},{ref:'core/..'},{runner:'shell'}]) assert.equal(api.targetCommand({...target,...bad}),null);
});
