import test from 'node:test';
import assert from 'node:assert/strict';

test("Accept a public GitHub repository address and reject ambiguous links", async () => {
  const api = await import('../../../../site/proposal-repo.mjs');
  const parse = api.proposalRepo;
  assert.equal(parse(' https://github.com/Team/Widget.js/ '), 'team/widget.js');
  assert.equal(parse('Team/Widget_2'), 'team/widget_2');
  for (const v of [null, '--bad/a', 'a/..', 'a/b/c', 'a/b#1', 'https://github.com/a/b/../c', 'https://u@github.com/a/b', 'a/b%2Fz', 'https://example.org/a/b']) assert.equal(parse(v), null);
});
