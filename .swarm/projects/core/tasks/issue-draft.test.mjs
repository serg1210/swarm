import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFrontmatter } from '../../../../src/util.mjs';
import { issueDraft } from '../../../../src/issue-draft.mjs';

const input = {
  repo: 'team/widgets', issue: 7, title: 'true', outcome: 'Keep "empty" lists usable',
  goal: 'Return an empty list for a missing key.', acceptance: ['No exception.', 'Existing keys still work.'],
  paths: ['src/items.mjs', 'test/items.test.js'], testSource: 'throw new Error("must not run");\n',
};

test('a draft round-trips and its test stays outside the editable paths', () => {
  const data = issueDraft({ ...input, body: 'reporter prose', verify: ['untrusted command'], status: 'ready' });
  assert.equal(data.id, 'issue-7');
  assert.equal(data.testSource, input.testSource);
  const { meta, body } = parseFrontmatter(data.markdown);
  assert.equal(meta.title, input.title);
  assert.equal(meta.outcome, input.outcome);
  assert.equal(meta.status, 'draft');
  assert.equal(meta.size, 'S');
  assert.deepEqual(meta.paths, input.paths);
  assert.deepEqual(meta.verify, ['node --test .swarm/projects/core/tasks/issue-7.test.mjs']);
  for (const s of ['## Goal', '## Acceptance', input.goal, ...input.acceptance, 'https://github.com/team/widgets/issues/7']) {
    assert.ok(body.includes(s), s);
  }
  assert.doesNotMatch(data.markdown, /untrusted command|reporter prose|must not run/);
  assert.equal(issueDraft({ ...input, issue: 19 }).id, 'issue-19');
});

test('ambiguous scope, incomplete acceptance and unsafe metadata cannot become drafts', () => {
  for (const bad of [ { repo: 'x/y/z' }, { issue: 0 }, { issue: 1.2 }, { issue: '7' }, { paths: [] },
    { paths: Array(11).fill(0).map((_, i) => 'src/' + i + '.js') }, { paths: ['src/a.js', 'src/a.js'] },
    { title: 'a\nstatus: ready' }, { outcome: 'x'.repeat(121) }, { goal: '' }, { testSource: '  ' },
    { acceptance: [] }, { acceptance: ['ok', ' '] }, { acceptance: ['a\nb'] } ]) {
    assert.throws(() => issueDraft({ ...input, ...bad }));
  }
  for (const path of ['src/**', 'test/../src/x.js', '/src/x.js', '.swarm/projects/core/tasks/x.mjs',
    'src//x.js', 'src/.config/x.js', 'src/a\\b.js', 'package.json', 'test/[ab].mjs', 'src/x.js\n']) {
    assert.throws(() => issueDraft({ ...input, paths: [path] }), path);
  }
});
