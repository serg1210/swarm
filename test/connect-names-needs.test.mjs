import test from 'node:test';
import assert from 'node:assert/strict';
import { projectLayers } from '../site/project-list.mjs';
import { runnerLabels } from '../site/target-command.mjs';
import { runners, guidedNames } from '../src/runners/index.mjs';

const project = {
  id: 'app', key: 'team/app#app', repo: 'team/app', name: 'App', milestones: [], open: 1, merged: 0, working: 0, review: 0,
  available: true, availabilityKnown: true, tasks: [{ ref: 'app/fix', title: 'Fix upload', state: 'o', size: 'S' }],
};
const panel = (options, p = project) => projectLayers(p, { active: 'Contribute', picked: 'app/fix', ...options });

test('the connect panel names the tools and sign-in commands the selected AI needs', () => {
  for (const runner of guidedNames) for (const paired of [false, true]) {
    const html = panel({ runner, paired });
    const needs = html.slice(html.indexOf('<details'), html.indexOf('id="cmd"'));
    const version = runner === 'codex' ? ` ${runners.codex.MIN_VERSION} or later` : '';
    const login = runners[runner].loginCommand ?? 'opencode auth login'; // OpenCode has no sign-in check in src/
    assert.ok(needs.includes(`install Node 20 or later, git, <a href="https://cli.github.com">GitHub CLI</a> and ${runnerLabels[runner]}${version}.`), runner);
    assert.ok(needs.includes(`Sign in with <code>gh auth login</code> and <code>${login}</code>.`), runner);
  }
});

test('a panel without a connect command names no tools', () => {
  const taken = { ...project, open: 0, tasks: [{ ...project.tasks[0], state: 'w' }] };
  for (const html of [panel({}, taken), panel({}, { ...project, available: false }), panel({ result: { state: 'running', text: 'Running.' } })]) {
    assert.doesNotMatch(html, /Node 20|auth login|id="cmd"/);
  }
});
