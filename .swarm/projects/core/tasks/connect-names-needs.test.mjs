import test from 'node:test';
import assert from 'node:assert/strict';
import { projectLayers } from '../../../../site/project-list.mjs';
import { runnerLabels } from '../../../../site/target-command.mjs';
import { runners, guidedNames } from '../../../../src/runners/index.mjs';

const project = {
  id: 'app', key: 'team/app#app', repo: 'team/app', name: 'App', milestones: [], open: 1, merged: 0, working: 0, review: 0,
  available: true, availabilityKnown: true, tasks: [{ ref: 'app/fix', title: 'Fix upload', state: 'o', size: 'S' }],
};
const panel = (options, p = project) => projectLayers(p, { active: 'Contribute', picked: 'app/fix', ...options });
const text = html => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
// What a visitor reads in the connect section before reaching the command.
const beforeCommand = html => html.slice(html.search(/<details/), html.indexOf('id="cmd"'));
const codes = html => [...html.matchAll(/<code[^>]*>([^<]*)<\/code>/g)].map(m => m[1]);
const logins = { claude: runners.claude.loginCommand, codex: runners.codex.loginCommand, opencode: 'opencode auth login' };

test('every AI in the list gets its own requirements and sign-in commands before the command', () => {
  assert.deepEqual(Object.keys(logins), guidedNames);
  for (const runner of guidedNames) {
    const html = beforeCommand(panel({ runner }));
    assert.match(text(html), /Node(\.js)? 20/, runner);
    assert.match(text(html), /\bgit\b/, runner);
    assert.match(html, /<a [^>]*href="https:\/\/cli\.github\.com\/?"/, runner);
    assert.ok(text(html).includes(runnerLabels[runner]), runner);
    assert.ok(codes(html).includes('gh auth login'), runner);
    for (const [name, login] of Object.entries(logins)) assert.equal(codes(html).includes(login), name === runner, runner + ': ' + login);
    assert.equal(text(html).includes(runners.codex.MIN_VERSION), runner === 'codex', runner);
  }
});

test('the command and the rest of the instruction stay', () => {
  for (const paired of [false, true]) {
    const html = panel({ runner: 'codex', paired });
    assert.ok(html.includes('npx github:serg1210/swarm connect --runner codex<'));
    assert.match(text(beforeCommand(html)), /open the private link.*terminal open.*8 hours.*one click.*local network access/i);
    assert.match(text(html), /one attempt to make this change and run the project checks/);
    assert.equal(/id="work"/.test(html), paired);
  }
});

test('a panel without a connect command does not ask for any setup', () => {
  const taken = { ...project, open: 0, tasks: [{ ...project.tasks[0], state: 'w' }] };
  for (const html of [panel({}, taken), panel({}, { ...project, available: false }), panel({}, { ...project, availabilityKnown: false }),
    panel({ result: { state: 'running', text: 'Running.' } }), projectLayers(project, { active: 'Overview' })]) {
    assert.doesNotMatch(html, /auth login|id="cmd"/);
  }
});
