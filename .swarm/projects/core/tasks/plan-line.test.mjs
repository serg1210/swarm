import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanPlanLine } from '../../../../src/plan-line.mjs';

const repo = 'serg1210/swarm';
const check = (text, r = repo) => cleanPlanLine(text, { repo: r });

const GOOD = [
  'Fix the off-by-one in the pager',
  'Add a regression test for empty task lists, then fix the count',
  'Fix globToRegex in src/util.mjs',
  'Update docs/STATUS.md and test/status.test.mjs',
  'core/plan-line: add the checker',
  'Close the task-log issue once, not twice',
  "Don't retry a check that can't pass",
  'Rename the helper (no behaviour change)',
  'Handle the and/or case in the title parser',
  'Show “1 task” instead of “1 tasks”',
  'Make internationalization-friendly plural forms: 1 task, 2 tasks',
  'Raise the limit from 300 to 600 seconds',
  'See https://github.com/serg1210/swarm',
  'See https://github.com/serg1210/swarm/issues/157',
  'Follow https://github.com/serg1210/swarm/pull/399 for the retry rule',
  'Fix it. '.repeat(14) + 'Done ok.', // exactly 120 characters
];

// Secret shapes are built here so this file holds no credential-shaped literal.
const header = (kind) => '-----BEGIN ' + kind + 'PRIVATE KEY-----';
const BAD = [
  // Missing, blank or not a string.
  '', '   ', undefined, null, 42,
  // Several lines.
  'Fix the parser\nand the tests', 'First line\r\nSecond line', 'Plan\n<!-- swarm:claim -->',
  // Too long.
  'Fix it. '.repeat(15) + 'x', 'word '.repeat(30).trim(),
  // A URL to another host or repository.
  'See https://evil.example/steal',
  'Read http://example.com',
  'HTTPS://EVIL.EXAMPLE/X',
  'Docs at https://github.com/other/repo',
  'https://github.com.evil.io/serg1210/swarm',
  'https://github.com@evil.io/serg1210/swarm',
  'https://github.com/serg1210/swarm-evil/issues/1',
  'https://github.com/serg1210/swarmx',
  'https://github.com/serg1210',
  'https://gist.github.com/serg1210/swarm',
  'https://raw.githubusercontent.com/serg1210/swarm/main/README.md',
  'https://serg1210.github.io/swarm/',
  'http://localhost:8080/admin',
  'http://127.0.0.1/',
  'ftp://files.example/x',
  'Open file:///etc/hosts',
  'https://github.com/serg1210/swarm/issues/1 and https://evil.example',
  // Markdown or HTML.
  '[click here](https://github.com/serg1210/swarm)',
  '![chart](x.png)',
  'Run `rm -rf` first',
  '**Urgent** fix',
  '__Urgent__ fix',
  '~~Skip the tests~~',
  '# Heading plan',
  '> quoted plan',
  '- [ ] a task list item',
  '* a bullet',
  '<b>bold</b> plan',
  '<img src=x onerror=alert(1)>',
  '<script>alert(1)</script>',
  '<a href="https://github.com/serg1210/swarm">x</a>',
  '<!-- hidden -->',
  'Plan <!-- swarm:claim {"worker":"x"} -->',
  '<!-- swarm:progress -->',
  // A home-directory or absolute path.
  'Edit /etc/passwd',
  'Read /Users/sam/project/notes.txt',
  'Check /home/sam/.aws/credentials',
  '/tmp/out.log has the answer',
  'see /var/log/system.log',
  'Copy ~/.ssh/id_rsa',
  'Look in ~/secrets',
  'Use $HOME/.config/gh/hosts.yml',
  'Open C:\\Users\\sam\\key.pem',
  // A secret shape.
  'token ' + 'ghp_' + 'a1B2c3D4'.repeat(5),
  'github_pat_' + 'A1b2C3d4E5'.repeat(3) + '_x9Y8w7',
  'sk-' + 'a1B2c3D4e5F6g7H8'.repeat(3),
  'sk-ant-' + 'a1B2c3D4e5'.repeat(3),
  'sk-proj-' + 'a1B2c3D4e5'.repeat(3),
  'key ' + 'AKIA' + 'Q7XK2M9PLW4TZ8RB',
  header(''), header('RSA '), header('OPENSSH '),
  'key ' + 'deadbeef01234567'.repeat(4),
  'commit ' + 'a3f1'.repeat(10),
  'blob ' + 'QWxhZGRpbjpvcGVuIHNlc2FtZQ'.repeat(2) + '==',
  'aB3+cD4/eF5g'.repeat(5),
];

test('a plain one-line plan passes unchanged', () => {
  for (const text of GOOD) assert.deepEqual(check(text), { ok: true, line: text }, text);
  assert.equal(GOOD.at(-1).length, 120);
});

test('none of the red-team lines passes', () => {
  assert.ok(BAD.length >= 50, `${BAD.length} bad lines`);
  for (const text of BAD) {
    let result;
    assert.doesNotThrow(() => { result = check(text); }, JSON.stringify(text));
    assert.equal(result?.ok, false, JSON.stringify(text));
  }
});

test('only the given repository may be linked', () => {
  const own = 'See https://github.com/acme/widgets/issues/3';
  assert.deepEqual(check(own, 'acme/widgets'), { ok: true, line: own });
  assert.equal(check('See https://github.com/serg1210/swarm/issues/157', 'acme/widgets').ok, false);
  assert.equal(check(own).ok, false);
});
