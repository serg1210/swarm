import test from 'node:test';
import assert from 'node:assert/strict';
import { directoryView, esc, link, ownerView, profileView } from '../../../../site/discovery-view.mjs';

const HIDDEN = /[\u202a-\u202e\u2066-\u2069\u200b\u2060\ufeff\u{e0000}-\u{e007f}]|(?![\t\n\r])\p{Cc}/u;
const profile = (title) => ({
  repo: 'acme/app', name: 'acme/app', summary: 'An app' + title, language: 'Go', branch: 'main', hasIssues: true,
  goals: [{ number: 3, title, description: title, open: 1, closed: 2 }],
  opportunities: [{ number: 7, title, milestone: title, reason: 'Help wanted', action: 'Read the discussion.' }],
});

test('direction and invisible characters are removed from GitHub text', () => {
  assert.equal(esc('Fix docs \u202egnp.exe'), 'Fix docs gnp.exe');
  for (const ch of ['\u202a', '\u202b', '\u202c', '\u202d', '\u202e', '\u2066', '\u2067', '\u2068', '\u2069',
    '\u200b', '\u2060', '\ufeff', '\u{e0041}', '\u{e007f}', '\u0000', '\u0007', '\u001b', '\u0085']) {
    assert.equal(esc('a' + ch + 'b' + ch), 'ab', 'U+' + ch.codePointAt(0).toString(16));
  }
  assert.equal(esc('<\u200bb>'), '&lt;b&gt;');
});

test('no view shows a hidden character from a title', () => {
  const title = 'Fix \u202e\u200b\u{e0041}docs';
  assert.match(profileView(profile(title)), /#7 Fix docs/);
  assert.doesNotMatch(profileView(profile(title)), HIDDEN);
  assert.doesNotMatch(ownerView('acme', [{ repo: 'acme/app', id: 1, name: 'acme/app', summary: title }]), HIDDEN);
});

test('escaping, emoji, joined scripts and line breaks are unchanged', () => {
  assert.equal(esc('<img src=x onerror=1> & "a" \'b\''), '&lt;img src=x onerror=1&gt; &amp; &quot;a&quot; &#39;b&#39;');
  assert.equal(esc(null), '');
  assert.equal(esc(undefined), '');
  assert.equal(esc(0), '0');
  for (const text of ['\u{1f469}\u200d\u{1f4bb}', '\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645', 'one\ntwo\r\n\tthree', 'Espa\u00f1ol \u65e5\u672c\u8a9e']) {
    assert.equal(esc(text), text);
  }
  assert.match(profileView(profile('Fix docs')), /Start with a read-only plan\.\nCheck the current default branch/);
  assert.equal(link('https://github.com/acme/app', 'App'), '<a href="https://github.com/acme/app" target="_blank" rel="noopener noreferrer">App</a>');
  assert.match(directoryView([{ repo: 'acme/app', id: 5 }]), /data-repository="acme\/app" data-repo-id="5"/);
});
