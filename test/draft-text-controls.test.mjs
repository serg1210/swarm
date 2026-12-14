import test from 'node:test';
import assert from 'node:assert/strict';
import { issueDraft } from '../src/issue-draft.mjs';

// Every hidden character below is written as a \u escape so reviewers can see it.
const input = Object.freeze({
  repo: 'Org/Items', issue: 9, title: 'Keep drafts visible', outcome: 'Drafts read as written',
  goal: 'Return an empty list.', acceptance: Object.freeze(['No exception.']),
  paths: Object.freeze(['src/items.js']), testSource: 'export {};\n',
});

const hidden = [
  '\u0000', '\u0007', '\u0008', '\u000b', '\u000c', '\u000d', '\u001b', '\u007f', '\u0085',
  '\u00ad', '\u061c', '\u180e', '\u200b', '\u200c', '\u200d', '\u200e', '\u200f',
  '\u202a', '\u202b', '\u202c', '\u202d', '\u202e', '\u2060', '\u2066', '\u2067', '\u2068', '\u2069',
  '\ufeff', '\ufff9', '\u{e0001}', '\u{e0041}',
];

test('acceptance items refuse control and format characters, including tabs', () => {
  for (const ch of [...hidden, '\u0009']) {
    const item = 'Tests ' + ch + 'pass.';
    assert.throws(() => issueDraft({ ...input, acceptance: ['Fine.', item] }), JSON.stringify(item));
  }
});

test('the goal refuses control and format characters', () => {
  for (const ch of hidden) {
    const goal = 'Return ' + ch + 'an empty list.';
    assert.throws(() => issueDraft({ ...input, goal }), JSON.stringify(goal));
  }
  assert.throws(() => issueDraft({ ...input, goal: 'Line one.\r\n\u202eLine two.' }));
  assert.throws(() => issueDraft({ ...input, goal: 'Line one.\n\rLine two.' }));
});

test('the goal keeps LF, CRLF and tabs, and the text reaches the task unchanged', () => {
  for (const goal of ['Return an empty list.\n\tKeep existing keys.', 'First.\r\nSecond.\r\n\tThird.']) {
    assert.ok(issueDraft({ ...input, goal }).markdown.includes('## Goal\n' + goal + '\n'));
  }
  const acceptance = ['Visible text, "quotes" and café stay.', 'Second item.'];
  const { markdown } = issueDraft({ ...input, acceptance });
  assert.ok(markdown.includes('## Acceptance\n- ' + acceptance.join('\n- ') + '\n'));
});

test('the one-line rule for acceptance items still applies', () => {
  for (const item of ['a\nb', 'a\r\nb', 'a b', 'a b']) {
    assert.throws(() => issueDraft({ ...input, acceptance: [item] }), /one line/);
  }
});
