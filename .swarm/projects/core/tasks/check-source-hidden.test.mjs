import test from 'node:test';
import assert from 'node:assert/strict';
import { issueDraft } from '../../../../src/issue-draft.mjs';

// Every hidden character below is written as an escape so reviewers can see it.
const input = Object.freeze({
  repo: 'Org/Items', issue: 9, title: 'Keep drafts visible', outcome: 'Drafts read as written',
  goal: 'Return an empty list.', acceptance: Object.freeze(['No exception.']), paths: Object.freeze(['src/items.js']),
});
const withTest = (testSource) => issueDraft({ ...input, testSource });

test('a test source with a hidden character is refused', () => {
  for (const ch of ['\u0000', '\u0007', '\u0008', '\u001b', '\u007f', '\u0085', '\u00ad', '\u061c', '\u200b', '\u200d',
    '\u200e', '\u202a', '\u202e', '\u2060', '\u2066', '\u2069', '\ufeff', '\u{e0041}']) {
    const name = 'U+' + ch.codePointAt(0).toString(16);
    assert.throws(() => withTest("import test from 'node:test';\n// check " + ch + 'access\ntest();\n'), /testSource/, name);
  }
});

test('visible source is returned exactly as given', () => {
  for (const source of [
    'export {};\n',
    "import test from 'node:test';\r\n\r\ntest('x', () => {\r\n\tthrow new Error('red');\r\n});\r\n",
    '  // caf\u00e9, \u65e5\u672c\u8a9e and \u{1f600} are visible\n\n',
    "assert.equal(clean('a\\u202eb\\x1b'), 'ab');\n",
  ]) {
    assert.equal(withTest(source).testSource, source);
  }
});

test('the other fields and the blank check behave as before', () => {
  for (const bad of [undefined, null, 2, '', ' \n\t ']) assert.throws(() => withTest(bad), /testSource/);
  assert.throws(() => issueDraft({ ...input, testSource: 'x', goal: 'a\u202eb' }), /goal/);
  assert.match(withTest('x').markdown, /## Goal\nReturn an empty list\./);
});
