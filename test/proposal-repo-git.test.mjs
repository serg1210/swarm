import test from 'node:test';
import assert from 'node:assert/strict';
import { canonical, proposalRepo } from '../site/proposal-repo.mjs';
import { prepareProposal } from '../site/submit-project.mjs';

test('clone links name the same repository in every accepted form', () => {
  for (const prefix of ['https://github.com/', 'github.com/', '']) {
    for (const end of ['', '/', '.git', '.git/', '.GIT']) {
      assert.equal(proposalRepo(` ${prefix}Acme/App${end} `), 'acme/app', prefix + end);
    }
  }
});

test('only one suffix is dropped, and only from the end of the name', () => {
  assert.equal(proposalRepo('acme/app.git.git'), 'acme/app.git');
  for (const repo of ['acme/app.github.io', 'acme/app.git.js', 'acme/app-git', 'acme/git']) {
    assert.equal(proposalRepo('https://github.com/' + repo), repo);
  }
  assert.equal(canonical('acme/app'), true);
  assert.equal(canonical('acme/app.git'), false);
});

test('dropping the suffix never turns an invalid address into a repository', () => {
  for (const path of ['acme/..git', 'acme/...git', 'acme/app/.git', 'acme/app/tree/main.git', 'acme/app.git//',
    'acme/app.git?x', 'acme/app#x.git', 'acme.git']) {
    for (const prefix of ['https://github.com/', '']) assert.equal(proposalRepo(prefix + path), null, prefix + path);
  }
});

test('a pasted clone link is looked up by its repository name', async () => {
  const lookup = async repo => {
    assert.equal(repo, 'acme/app');
    return { status: 200, data: { id: 7, full_name: 'acme/app', private: false, archived: false, disabled: false } };
  };
  const result = await prepareProposal('https://github.com/acme/app.git', 'Improve tests', lookup);
  assert.equal(result.state, 'draft');
  assert.equal(result.repo, 'acme/app');
});
