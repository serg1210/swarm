import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPrompt } from '../src/worker.mjs';

for (const editable of [false, true]) {
  test(`worker instructions with ${editable ? 'editable' : 'protected'} tests`, () => {
    const project = { id: 'demo', verify: [], protect: editable ? [] : ['test/**'] };
    const paths = editable ? ['src/a.js', 'test/a.js'] : ['src/a.js'];
    const task = { ref: 'demo/a', title: 'Change A', body: 'Update A.', paths, verify: [] };
    const prompt = buildPrompt({ project, task, agentShell: true });
    assert.ok(prompt.includes('only files matching: ' + paths.join(', ') + '\n'));
    if (!editable) assert.match(prompt, /Never change: .*test\/\*\*/);
    assert.match(prompt, /Protected paths override allowed paths/);
    assert.match(prompt, /tests only in allowed, unprotected files/);
    assert.match(prompt, /existing checks and report any test coverage gap/);
    assert.match(prompt, /Retry only when authorized/);
    assert.doesNotMatch(prompt, /has no network|one more attempt|in a sandbox/);
  });
}
