import test from 'node:test';
import assert from 'node:assert/strict';
import { proposalRepo } from '../../../../site/proposal-repo.mjs';

test('a trailing .git is dropped', () => {
  assert.equal(proposalRepo('https://github.com/acme/app.git'), 'acme/app');
  assert.equal(proposalRepo('https://github.com/Acme/App.git/'), 'acme/app');
  assert.equal(proposalRepo('github.com/acme/app.git'), 'acme/app');
  assert.equal(proposalRepo('acme/app.git'), 'acme/app');
});

test('other names are unchanged', () => {
  assert.equal(proposalRepo('https://github.com/acme/app'), 'acme/app');
  assert.equal(proposalRepo('acme/app.github.io'), 'acme/app.github.io');
  assert.equal(proposalRepo('acme/..'), null);
  assert.equal(proposalRepo('not a repo'), null);
});
