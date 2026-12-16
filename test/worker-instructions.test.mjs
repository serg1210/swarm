import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPrompt } from '../src/worker.mjs';
import { protectedGlobs } from '../src/project.mjs';
import { matchesAny } from '../src/util.mjs';

const project = { id: 'sample', verify: [], protect: ['tests/private/**'] };
const task = { ref: 'sample/check', title: 'Check', body: 'Update tests', paths: ['src/**'], verify: [] };

for (const [allowed, file] of [
  ['src/**', 'src/a.test.mjs'],
  ['test_foo.py', 'test_foo.py'],
  ['src/foo_test.go', 'src/foo_test.go'],
]) {
  test(`an authorized test file is not excluded by its name or glob: ${file}`, () => {
    const paths = [allowed];
    assert.ok(matchesAny(file, paths) && !matchesAny(file, protectedGlobs(project)));
    for (const mode of ['cli', 'shell', 'connector']) {
      const p = buildPrompt({ project, task: { ...task, paths, body: 'Update ' + file }, mode });
      assert.ok(p.includes(allowed));
      assert.doesNotMatch(p, /test edits are not permitted|do not add or change tests/i);
      assert.match(p, /test[^\n]*allowed(?: paths|, unprotected files)/i);
    }
  });
}

for (const [mode, command] of [['shell', 'task finish'], ['connector', 'swarm_finish']]) {
  test(`${mode} explains how to repeat finish after a retryable failure`, () => {
    const prompt = buildPrompt({ project, task, mode, session: 'demo', workDir: '/demo' });
    const line = prompt.split('\n').find(s => s.includes(command) && s.includes('summary'));
    assert.match(line, /failure with attempts (left|remaining).*fix.*(?:call|run).*again/i);
  });
}
