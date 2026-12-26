import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanPlanLine } from '../src/plan-line.mjs';

const repo = 'acme/widgets';
const home = 'https://github.com/acme/widgets';
const check = (text) => cleanPlanLine(text, { repo });

const GOOD = [
  'Fix the off-by-one in src/util.mjs, then ./test/util.test.mjs',
  'core/plan-line: add the checker to the task-log and disk-cache',
  'Handle and/or, 1/2, 2*3*4 and a < 5 in the parser',
  'Keep snake_case_names and MY_CONST as they are',
  'Protect everything under test/** from edits',
  'Pin actions/checkout@v4 and semver@7.6.0',
  'Rename src/components/MyBigButton2/index2.mjs',
  'Split .swarm/projects/core/tasks/plan-line-claim.md in two',
  'Update a-very-long-kebab-case-file-name-for-the-board.mjs',
  'Zeige „1 Aufgabe“ für çok dilli başlıklar ❤\ufe0f',
  'Fix #12 and acme/widgets#13',
  `See ${home}.`,
  `See (${home}/issues/3), then ${home}/blob/main/src/board/github.mjs#L10`,
  'See https://github.com/Acme/Widgets/pull/4?',
  'x '.repeat(59) + 'ok',
];

// Secret shapes are built at run time so this file holds no credential-shaped literal.
const KEY = 'a1B2c3D4';
const BAD = {
  'not one line of text': [
    undefined, null, 42, {}, ['Fix it'], '', ' \t ', '\u3164', '\u2800',
    'x'.repeat(5) + ' y'.repeat(58), 'One\nTwo', 'One\rTwo', 'One\u2028Two', 'One\u0085Two', 'One\vTwo', 'One\tTwo',
    'Fix \u202etxt.exe', 'Fix pay\u200bpal', 'Hide \u{e0041}\u{e0042}', 'Bell \u0007',
  ],
  'a foreign link': [
    'https://evil.example', 'HTTP://EVIL.EXAMPLE', 'www.evil.example', 'http:evil.example', 'https:\\\\evil.example',
    'https://github.com', 'https://github.com/acme', 'https://github.com/acme/widgets-evil', 'https://github.com/acme/widgets.evil/x',
    'https://github.com.evil.io/acme/widgets', 'https://github.com@evil.io/acme/widgets', 'https://github.com:443@evil.io/acme/widgets',
    'https://x@github.com/acme/widgets', 'http://github.com/acme/widgets', 'https://gist.github.com/acme/widgets',
    `${home}/../../evil/repo`, `${home}/%2e%2e/%2E%2E/evil/repo`, `${home}/..`, `${home}\\..\\evil`, `${home}%2Fevil`,
    `${home}/issues/1,https://evil.example`, `${home}/https://evil.example`,
    'ftp://evil.example/x', 'mailto:sam@evil.example', 'Write to sam@evil.example', 'javascript:alert(1)',
    'Ask @octocat to look', 'Same as evil/repo#12',
  ],
  'Markdown or HTML': [
    `[x](${home})`, '![x](y.png)', '[x][y]', '[x]: y', 'Run `ls`', '**now**', 'a**b**c', '__now__', '~~now~~', '~now~', '*now* fix', '_now_ fix',
    '# Plan', '  ## Plan', '> Plan', '- Plan', '+ Plan', '* Plan', '1. Plan', '2) Plan', '---', '    indented code',
    '<b>x</b>', '</div>', '<img src=x', '<!-- x', '<!-- swarm:claim {} -->', 'x -->', '<?php', '&lt;b&gt;', '&#60;b', '&#x3c;b&#x3e;', '\\<b',
  ],
  'a private path': [
    '/etc/passwd', 'Read (/etc/passwd)', 'path=/etc/passwd', 'at:/Users/sam/x', '"/home/sam/x"', '//server/share', '\\\\server\\share',
    `${home}/issues/1,/etc/passwd`, '~/.ssh/id_rsa', '~sam/x', '$HOME/x', '${HOME}/x', '%USERPROFILE%\\x', 'C:\\Users\\sam', 'd:/work/x',
  ],
  'a secret shape': [
    'ghp_' + KEY.repeat(5), 'token_ghp_' + KEY, 'gho_' + KEY.repeat(5), 'github_pat_' + KEY.repeat(4),
    'sk-' + KEY.repeat(2), 'sk-' + 'abcdefgh'.repeat(3), 'sk-ant-' + KEY.repeat(3), 'sk-proj-' + KEY.repeat(3),
    'AKIA' + 'Q7XK2M9PLW4TZ8RB', 'AKIA' + 'IOSFODNN7EXAMPLE', 'xoxb-' + '1234567890-' + KEY,
    '-----BEGIN ' + 'PRIVATE KEY-----', '-----BEGIN ' + 'PGP PRIVATE KEY BLOCK-----',
    'deadbeef'.repeat(4), 'DEADBEEF'.repeat(8), 'QWxhZGRpbjpvcGVu'.repeat(2) + '==',
    'aB3+cD4/eF5g'.repeat(4), 'aB3_cD4-eF5g'.repeat(4), 'wJalrXUtnFEMI/K7MDENG/' + 'bPxRfiCYzzKEYabcQe',
    `${home}/commit/` + 'a3f1'.repeat(10),
  ],
};

test('a plain line passes unchanged, up to 120 characters', () => {
  for (const text of GOOD) assert.deepEqual(check(text), { ok: true, line: text }, text);
  assert.equal(GOOD.at(-1).length, 120);
});

for (const [kind, lines] of Object.entries(BAD)) {
  test(`red team: ${kind} is refused and not echoed`, () => {
    for (const text of lines) assert.deepEqual(check(text), { ok: false, line: '' }, JSON.stringify(text));
  });
}

test('red team: a link, path or secret is refused in the middle of a line too', () => {
  for (const kind of ['a foreign link', 'a private path', 'a secret shape']) {
    for (const text of BAD[kind]) assert.equal(check(`Fix it: ${text} now`).ok, false, text);
  }
});

test('the red-team list has at least 50 lines', () => {
  assert.ok(Object.values(BAD).flat().length >= 50);
});

test('without a usable repository no link passes', () => {
  assert.equal(cleanPlanLine('Fix the pager').ok, true);
  for (const r of [undefined, null, '', 'acme', '../..', 'other/repo']) assert.equal(cleanPlanLine(`See ${home}`, { repo: r }).ok, false, String(r));
});
