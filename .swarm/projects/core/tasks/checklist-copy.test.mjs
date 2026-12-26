import test from 'node:test';
import assert from 'node:assert/strict';
import { projectLayers } from '../../../../site/project-list.mjs';

const view = milestones => projectLayers({
  id: 'core', name: 'Core', tasks: milestones.flatMap(m => m.tasks), milestones, open: 0, review: 0, working: 0,
}, { active: 'Versions', expanded: true });
const ms = (id, state) => ({ id, title: 'Version ' + id, total: 1, done: state === 'm' ? 1 : 0,
  tasks: [{ ref: 'core/' + id, title: '<touch> & try', state }] });

test('each populated row copies only its own escaped text, even after refresh', () => {
  for (const state of ['r', 'm']) {
    const html = view([ms('a', state), ms('b', 'o'), { id: 'c', title: 'Empty', tasks: [] }]);
    const targets = [...html.matchAll(/<button\b[^>]*data-copy="([^"]+)"[^>]*>\s*Copy checklist\s*<\/button>/g)].map(m => m[1]);
    assert.equal(targets.length, 2);
    assert.equal(new Set(targets).size, 2);
    const blocks = [...html.matchAll(/<code\b([^>]*)>([\s\S]*?)<\/code>/g)];
    for (const [i, id] of targets.entries()) {
      const matches = blocks.filter(m => m[1].includes('id="' + id + '"'));
      assert.equal(matches.length, 1);
      assert.match(matches[0][1], /\bhidden\b/);
      const task = i ? 'b' : 'a', mark = !i && state === 'm' ? 'x' : ' ';
      assert.equal(matches[0][2], '## Version ' + task + '\n\n- [' + mark + '] core/' + task + ' — &lt;touch&gt; &amp; try');
    }
  }
});
