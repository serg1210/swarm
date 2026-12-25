import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const page = readFileSync(new URL('../../../../site/index.html', import.meta.url), 'utf8');
const handler = page.slice(page.indexOf('const copyResets ='), page.indexOf('function tick(expire'));

/** Run the page's own copy handler for one button. `inline` is the status line some buttons have beside them. */
function copyButton({ hidden = false, inline = null } = {}) {
  const code = { textContent: 'claude plugin install swarm', hidden };
  const shared = { textContent: '' };
  const button = { textContent: 'Copy', dataset: { copy: 'c-main' }, closest: () => inline && { querySelector: () => inline } };
  const target = { closest: selector => selector === 'button[data-copy]' ? button : null };
  const byId = id => ({ 'c-main': code, 'copy-status': shared })[id] ?? null;
  const timers = [];
  const state = { deny: false, code, shared, button, timers };
  let click;
  vm.runInNewContext(handler, {
    document: { addEventListener: (kind, fn) => { click = fn; }, getElementById: byId, querySelector: s => byId(s.replace('#', '')) },
    $: byId,
    navigator: { clipboard: { writeText: async () => { if (state.deny) throw Error('denied'); } } },
    getSelection: () => ({ selectAllChildren() {} }),
    clearTimeout() {}, setTimeout: fn => timers.push(fn),
  });
  state.click = () => click({ target });
  return state;
}

test('the page has one empty, visually hidden status line for copy results', () => {
  const body = page.slice(page.indexOf('<body'), page.indexOf('<script type="importmap">')).replace(/<template[\s\S]*?<\/template>/g, '');
  const tags = [...body.matchAll(/<(\w+)\b([^>]*\bid="copy-status"[^>]*)>([^<]*)</g)];
  assert.equal(tags.length, 1, 'exactly one element with id="copy-status" outside the templates');
  const [, , attrs, text] = tags[0];
  assert.match(attrs, /\brole="status"|\baria-live="polite"/);
  assert.match(attrs, /\bclass="[^"]*\bsr\b[^"]*"/, 'uses the visually hidden class');
  assert.doesNotMatch(attrs, /\bhidden\b|aria-hidden/);
  assert.equal(text.trim(), '');
});

test('a successful copy is announced and the command stays on the page', async () => {
  const page = copyButton();
  await page.click();
  assert.match(page.shared.textContent, /copied/i);
  assert.equal(page.button.textContent, 'Copied');
  assert.equal(page.code.hidden, false, 'a visible command must not disappear after it is copied');
  // Emptied with the button label, so the next copy is a change and is announced again.
  for (const run of page.timers) run();
  assert.equal(page.button.textContent, 'Copy');
  assert.equal(page.shared.textContent, '');
});

test('a blocked clipboard is announced with what to do next', async () => {
  const page = copyButton({ hidden: true });
  page.deny = true;
  await page.click();
  assert.match(page.shared.textContent, /copy manually/i);
  assert.equal(page.button.textContent, 'Selected');
  assert.equal(page.code.hidden, false);
});

test('a version checklist keeps its own visible status line', async () => {
  const inline = { textContent: '' };
  const page = copyButton({ hidden: true, inline });
  await page.click();
  assert.equal(inline.textContent, 'Checklist copied.');
  assert.equal(page.code.hidden, true);
  assert.equal(page.shared.textContent, '', 'announced once, not twice');
  page.deny = true;
  await page.click();
  assert.match(inline.textContent, /copy manually/i);
  assert.equal(page.shared.textContent, '');
});
