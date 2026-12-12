import test from 'node:test';
import assert from 'node:assert/strict';
import { connectStreams, elapsed } from '../site/stream.mjs';
import { agentLine } from '../site/project-list.mjs';

function line(key, status) {
  const spin = { textContent: '' };
  const text = { dataset: { status }, textContent: status };
  return { dataset: { line: key }, spin, text, querySelector: sel => sel === '.spin' ? spin : text };
}

function setup() {
  let now = 0, timer = null;
  const clock = {
    Date: { now: () => now },
    setInterval(fn, ms) { assert.equal(ms, 60); assert.equal(timer, null); timer = fn; return 1; },
    clearInterval() { timer = null; },
  };
  const events = { addEventListener(k, fn) { this[k] = fn; } };
  const doc = { ...events, hidden: false, lines: [], querySelectorAll: () => doc.lines };
  const motion = { ...events, matches: false };
  const sync = connectStreams(doc, motion, clock);
  return { doc, motion, running: () => !!timer,
    draw(...lines) { doc.lines = lines; sync(); },
    advance(ms) { now += ms; timer?.(); },
  };
}

test('the prototype star advances every 120ms and reveals two characters every 60ms across all views', () => {
  const env = setup();
  const row = line('a', 'Running check: unit-tests');
  const pane = line('a', row.text.dataset.status);
  const other = line('b', 'Claimed, agent claude starting');
  env.draw(row, pane, other);
  assert.equal(row.text.textContent, 'Ru');
  assert.equal(row.spin.textContent, '·');
  assert.equal(other.spin.textContent, '✶');
  env.advance(60);
  assert.equal(row.text.textContent, 'Runn');
  assert.equal(pane.text.textContent, row.text.textContent);
  assert.equal(row.spin.textContent, '·');
  env.advance(60);
  for (const glyph of ['✢','✳','✶','✻','✽','✻','✶','✳','✢','·']) {
    assert.equal(row.spin.textContent, glyph);
    assert.equal(pane.spin.textContent, glyph);
    env.advance(120);
  }
  assert.equal(row.text.textContent, row.text.dataset.status);
});

test('rerenders and heartbeats preserve the reveal, while an edited comment changes only its own line', () => {
  const env = setup();
  env.draw(line('a', 'Writing'), line('b', 'Testing'));
  env.advance(600);
  const a = line('a', 'Writing'), b = line('b', 'Testing');
  env.draw(b, a);
  assert.equal(a.text.textContent, 'Writing');
  const check = line('a', 'Running check: unit-tests');
  env.draw(b, check);
  assert.equal(check.text.textContent, 'Ru');
  assert.equal(b.text.textContent, 'Testing');
  env.advance(120);
  const dock = line('a', check.text.dataset.status);
  env.draw(check, dock, b);
  assert.equal(dock.text.textContent, 'Runnin');
  assert.equal(check.text.textContent, dock.text.textContent);
  env.draw();
  assert.equal(env.running(), false);
  env.advance(1000);
  assert.equal(check.text.textContent, 'Runnin');
});

test('hidden tabs stop work, and reduced motion exposes the full status with no active timer', () => {
  const env = setup();
  const a = line('a', 'Running check: unit-tests');
  env.draw(a);
  env.doc.hidden = true;
  env.doc.visibilitychange();
  assert.equal(env.running(), false);
  env.advance(5000);
  env.doc.hidden = false;
  env.doc.visibilitychange();
  assert.equal(a.text.textContent, a.text.dataset.status);
  assert.equal(env.running(), true);
  env.motion.matches = true;
  env.motion.change();
  const b = line('b', 'Claimed, agent claude starting');
  env.draw(a, b);
  assert.equal(b.spin.textContent, '✳');
  assert.equal(b.text.textContent, b.text.dataset.status);
  assert.equal(env.running(), false);
});

test('the elapsed counter uses the update time and complete text remains available to assistive tech', () => {
  const at = new Date(0).toISOString();
  assert.equal(elapsed(at, -1), '0s');
  assert.equal(elapsed(at, 59000), '59s');
  assert.equal(elapsed(at, 61000), '1m 01s');
  assert.equal(elapsed('invalid', 1000), '');
  const entry = { ref: 'core/jobs', who: 'A', status: '<script>text', key: 'key', step: 3, total: 4, at };
  const html = agentLine(entry, 'Task', 'feed');
  assert.match(html, /class="ll-full">&lt;script&gt;text/);
  assert.match(html, /aria-hidden="true" class="ll-status"/);
  assert.match(html, /step 3 of 4/);
  assert.doesNotMatch(html, /<script>/);
});
