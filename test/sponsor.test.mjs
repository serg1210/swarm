import test from 'node:test';
import assert from 'node:assert/strict';
import { consent, detectVerify, isPolicyPath, sponsorProject, tasksFromIssues, validateRepo } from '../src/sponsor.mjs';

const runs = (files) => detectVerify(files).map((step) => step.run);
const issue = (number, more = {}) => ({
  number, title: 'Issue ' + number, html_url: 'https://github.com/O/R/issues/' + number,
  state: 'open', labels: [{ name: 'good first issue' }], assignees: [], linkedPullRequests: [], ...more,
});

test('detects all ecosystems in order and returns only fixed commands', () => {
  const files = Object.assign(Object.create(null), {
    'go.mod': '', 'Cargo.toml': '', 'pytest.ini': '', 'src/test_widgets.py': '',
    'package.json': JSON.stringify({ scripts: { test: 'some project-specific command' } }),
    '.github/workflows/ci.yml': 'run: another command',
  });
  assert.deepEqual(runs(Object.freeze(files)), ['npm test', 'python -m pytest', 'cargo test', 'go test ./...']);
  assert.deepEqual(runs({ 'tests/test_one.py': '' }), []);
  assert.deepEqual(runs({ 'pyproject.toml': '' }), []);
  assert.deepEqual(runs({ 'setup.cfg': '', 'tests/unit/one.py': '' }), ['python -m pytest']);
  assert.deepEqual(runs({ 'package.json': '{', 'go.mod': '' }), ['go test ./...']);
  for (const script of ['', '  ', null, 12, 'echo "Error: NO TEST SPECIFIED" && exit 1']) {
    assert.deepEqual(runs({ 'package.json': JSON.stringify({ scripts: { test: script } }) }), []);
  }
});

test('policy discovery and consent use the same paths and refusals override other text', () => {
  for (const [path, rule] of [
    ['CONTRIBUTING.md', 'AI-generated contributions are **not**\naccepted.'],
    ['.github/CONTRIBUTING.rst', 'We don’t accept pull requests written with AI.'],
    ['docs/ai-policy.md', 'No AI‑assisted code.'],
    ['docs/policies/LLM_POLICY.md', 'Use of LLMs for code is prohibited.'],
    ['.github/AI_POLICY.md', 'ChatGPT generated changes cannot be accepted.'],
    ['AI.md', 'Please do not use generative AI for your changes.'],
    ['README', 'AI-written pull requests will be rejected.'],
    ['.github/PULL_REQUEST_TEMPLATE.md', 'Contributions written by AI are not welcome.'],
  ]) {
    assert.equal(isPolicyPath(path), true, path);
    const result = consent({ 'AGENTS.md': 'AI is welcome.', [path]: rule });
    assert.equal(result.ok, false, rule);
    assert.ok(result.reason.includes(path));
  }
  assert.equal(isPolicyPath('.swarm-optout'), true);
  assert.equal(consent({ '.swarm-optout': '' }).ok, false);
  assert.equal(consent({}, { topics: ['test', 'NO-SWARM'] }).ok, false);
  assert.equal(consent({ 'CONTRIBUTING.md': null }).ok, false);
  assert.equal(consent({}, { topics: null }).ok, false);
});

test('silence or a disclosure rule only clears discovery', () => {
  const result = consent({
    'docs/CONTRIBUTING.md': 'We do not ban AI. Please disclose AI assistance. We do not accept changes without tests.',
    'src/examples/AI.md': 'No AI submissions.',
    '.github/workflows/ai.yml': 'Reject AI',
  });
  assert.equal(result.ok, true);
  assert.match(result.reason, /permission/);
});

test('invalid or incomplete issue evidence is skipped', () => {
  const malformed = [
    { state: 'closed' }, { pull_request: {} }, { assignee: { login: 'busy' } }, { assignees: [{}] },
    { assignees: null }, { assignees: {} }, { linkedPullRequests: null }, { linkedPullRequests: {} },
    { linkedPullRequests: [{ draft: true }] }, { labels: null }, { labels: [null, {}, { name: 42 }] },
    { title: ' ' }, { title: {} }, { number: 1.25 }, { number: -1 }, { html_url: 'javascript:alert(1)' },
    { html_url: 'https://github.com/o/r/issues/999' }, { html_url: 'https://github.com.evil/o/r/issues/1' },
  ];
  assert.deepEqual(tasksFromIssues([null, ...malformed.map((fields, n) => issue(n + 1, fields))]), []);
  for (const max of [0, -1, 0.5, Infinity]) assert.deepEqual(tasksFromIssues([issue(1)], { max }), []);
});

test('duplicate pages keep the original order, conflicting assignments exclude a task, and the limit applies last', () => {
  const first = Object.freeze(issue(4, { labels: ['Help Wanted'], title: ' Hello\nworld ' }));
  const issues = [issue(1), first, first, issue(2), issue(1, { assignees: [{}] }), issue(3)];
  const tasks = tasksFromIssues(issues, { max: 2 });
  assert.deepEqual(tasks.map((t) => t.issue), [4, 2]);
  assert.equal(tasks[0].title, 'Hello world');
  assert.equal(tasksFromIssues(Array.from({ length: 25 }, (_, i) => issue(i + 1))).length, 20);
  const long = issue(7, { labels: [{ name: 'Bug' }], title: 'a'.repeat(119) + '🐝' });
  assert.equal(tasksFromIssues([long], { labels: ['bug'] })[0].title, 'a'.repeat(119));
});

test('overlay validates the target, binds links to its repository and has no implicit publication permission', () => {
  for (const repo of ['-x/r', 'o/../r', 'o/..', 'o/r#main', 'o/r?', 'o/r\n', 'o%2Fr', 'https://github.com/o/r']) {
    assert.throws(() => validateRepo(repo));
  }
  const args = { repo: 'o/r', files: { 'go.mod': '' }, issues: [issue(1), issue(2, { html_url: 'https://github.com/x/r/issues/2' })] };
  const result = sponsorProject(args);
  assert.deepEqual(result.tasks, [{ id: 'issue-1', title: 'Issue 1', issue: 1, url: args.issues[0].html_url, size: 'M', status: 'ready' }]);
  assert.deepEqual(result.limits, { maxOpenPulls: 2 });
  assert.equal(result.sponsored, true);
  assert.throws(() => sponsorProject({ ...args, files: {} }), /^Error: No checks:/);
  assert.throws(() => sponsorProject({ ...args, files: { '.swarm-optout': '' } }), /^Error: No consent:/);
});
