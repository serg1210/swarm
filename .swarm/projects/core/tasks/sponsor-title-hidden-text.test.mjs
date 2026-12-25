import test from 'node:test';
import assert from 'node:assert/strict';
import { consent, tasksFromIssues } from '../../../../src/sponsor.mjs';

const titles = (...list) => tasksFromIssues(list.map((title, i) => ({
  number: i + 1, html_url: 'https://github.com/acme/app/issues/' + (i + 1), title, state: 'open', labels: ['help wanted'], assignees: [],
}))).map((t) => t.title);
const hidden = Array.from('note', (ch) => String.fromCodePoint(0xe0000 + ch.codePointAt(0))).join('');
const visible = (s) => s.replace(/ +/g, ' ');

test('format characters in a title become spaces', () => {
  assert.deepEqual(titles('Fix the typo' + hidden), ['Fix the typo']);
  for (const ch of ['\u200b', '\u2060', '\ufeff', '\u00ad', '\u2028', '\u2029', '\u{e0041}', '\u202e', '\u0007']) {
    const [title] = titles('Fix' + ch + ch + 'docs');
    assert.equal(visible(title), 'Fix docs', 'U+' + ch.codePointAt(0).toString(16));
  }
});

test('an issue whose title shows nothing is skipped', () => {
  assert.deepEqual(titles('\u200b\u2060', hidden, '\u200d\u200c', ' \u200b\u200d ', 'Real title'), ['Real title']);
});

test('ordinary titles, emoji and joined scripts are unchanged', () => {
  const list = ['Add a "dark" mode & <b>tests</b>', 'Welcome \u{1f469}\u200d\u{1f4bb} contributors', '\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645', 'Espa\u00f1ol \u65e5\u672c\u8a9e'];
  assert.deepEqual(titles(...list), list);
  assert.deepEqual(titles('  padded\ttitle '), ['padded title']);
  assert.equal(titles('x'.repeat(300))[0].length, 120);
});

test('a policy file name in a reason is cleaned the same way', () => {
  const { ok, reason } = consent({ ['docs/AI policy' + hidden + '.md']: 'We do not accept AI contributions.' });
  assert.equal(ok, false);
  assert.match(reason, /^AI contributions restricted in docs\/AI policy *\.md$/);
});
