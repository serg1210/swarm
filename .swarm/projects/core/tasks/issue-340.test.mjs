import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPrompt } from '../../../../src/worker.mjs';

for (const mode of ['cli', 'shell', 'connector']) {
  for (const editable of [false, true]) {
    test(mode + (editable ? ' editable tests' : ' protected tests'), () => {
      const project = {id:'demo',verify:[],protect:editable ? [] : ['tests/**']};
      const task = {ref:'demo/parser',title:'Parser',body:'Parse digits.',verify:[],
        paths:editable ? ['src/parser.mjs','tests/parser.mjs'] : ['src/parser.mjs']};
      const prompt = buildPrompt({project,task,mode,session:'trial',workDir:'/project'});
      assert.ok(prompt.includes('src/parser.mjs'));
      assert.ok(prompt.includes(editable ? 'tests/parser.mjs' : 'tests/**'));
      assert.doesNotMatch(prompt,/one more attempt|steps in a sandbox with no network access/i);
      assert.match(prompt,/remaining (?:attempts|retries)|attempts (?:left|remaining)/i);
      assert.doesNotMatch(prompt,/^- Add or update tests when you change behaviour\.$/m);
      assert.match(prompt,/test[^\n]*(?:allowed|permitted|writable|within scope)/i);
      assert.match(prompt,/(?:report|explain|flag)[^\n]*(?:test|gap|scope)/i);
      if (mode !== 'cli') assert.match(prompt,/swarm_abandon|task abandon/);
    });
  }
}
