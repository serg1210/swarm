import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../../../../site/index.html', import.meta.url), 'utf8');

// A small cascade: which value does the page's own CSS give one element?
// An element is { tag, id, cls, attrs, pseudo, parent }. Selectors with other pseudo-classes never match.
const css = [...page.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
function rulesIn(text, media = '') {
  const rules = [];
  for (let i = 0, start = 0; i < text.length; i++) {
    if (text[i] === ';') start = i + 1; // an @ statement without a block
    if (text[i] !== '{') continue;
    const head = text.slice(start, i).trim();
    let end = i + 1;
    for (let depth = 1; depth; end++) depth += text[end] === '{' ? 1 : text[end] === '}' ? -1 : 0;
    const inner = text.slice(i + 1, end - 1);
    if (/^@(media|supports|layer)/.test(head)) rules.push(...rulesIn(inner, media + head));
    else if (head[0] !== '@') rules.push({ selectors: split(head, ','), body: inner, media });
    i = end - 1;
    start = end;
  }
  return rules;
}
function split(text, separator) {
  const parts = [''];
  let depth = 0;
  for (const ch of text) {
    depth += '(['.includes(ch) ? 1 : ')]'.includes(ch) ? -1 : 0;
    if (ch === separator && !depth) parts.push(''); else parts[parts.length - 1] += ch;
  }
  return parts.map(s => s.trim()).filter(Boolean);
}
const add = (a, b) => a.map((n, i) => n + b[i]);
const top = list => list.filter(Boolean).sort((a, b) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2])[0];
// Specificity as [ids, classes, tags] when the selector matches, otherwise null.
function compound(el, text) {
  let score = [0, 0, 0], pseudo = '', rest = text;
  while (rest) {
    const m = /^(?:(\*)|([\w-]+)|#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:=["']?([^"'\]]*)["']?)?\]|::([\w-]+)|:(is|where|not)\()/.exec(rest);
    if (!m) return null;
    rest = rest.slice(m[0].length);
    if (m[2]) { if (m[2] !== el.tag) return null; score = add(score, [0, 0, 1]); }
    if (m[3]) { if (m[3] !== el.id) return null; score = add(score, [1, 0, 0]); }
    if (m[4]) { if (!(el.cls || '').split(' ').includes(m[4])) return null; score = add(score, [0, 1, 0]); }
    if (m[5]) {
      const value = el.attrs?.[m[5]];
      if (value === undefined || (m[6] !== undefined && value !== m[6])) return null;
      score = add(score, [0, 1, 0]);
    }
    if (m[7]) pseudo = m[7];
    if (m[8]) {
      let depth = 1, n = 0;
      for (; depth; n++) depth += rest[n] === '(' ? 1 : rest[n] === ')' ? -1 : 0;
      const hit = top(split(rest.slice(0, n - 1), ',').map(s => matches({ ...el, pseudo: undefined }, s)));
      if (Boolean(hit) === (m[8] === 'not')) return null;
      if (hit && m[8] === 'is') score = add(score, hit);
      if (m[8] === 'not') score = add(score, [0, 1, 0]);
      rest = rest.slice(n);
    }
  }
  return pseudo === (el.pseudo || '') ? score : null;
}
function matches(el, selector) {
  const parts = split(selector.replace(/\s*>\s*/g, ' > '), ' ');
  const own = compound(el, parts.pop());
  if (!own || !parts.length) return own;
  const direct = parts.at(-1) === '>' && parts.pop();
  for (let up = el.parent; up; up = direct ? null : up.parent) {
    const score = matches(up, parts.join(' '));
    if (score) return add(own, score);
  }
  return null;
}
const rules = rulesIn(css);
function winner(el, names, media = () => false) {
  let best;
  for (const { selectors, body, media: query } of rules) {
    if (query && !media(query)) continue;
    const score = top(selectors.map(s => matches(el, s)));
    if (!score) continue;
    for (const line of split(body, ';')) {
      const [, name, value, important] = /^([\w-]+)\s*:\s*([\s\S]*?)\s*(!important)?$/.exec(line) || [];
      if (!names.includes(name)) continue;
      const rank = [important ? 1 : 0, ...score];
      const order = best ? rank.map((n, i) => n - best.rank[i]).find(Boolean) ?? 0 : 0;
      if (order >= 0) best = { rank, value };
    }
  }
  return best?.value;
}
const tree = (...chain) => chain.reduce((parent, el) => ({ ...el, parent }), undefined);

const highContrast = query => /forced-colors\s*:\s*active/.test(query);
// forced-color-adjust is inherited; a pseudo-element inherits from its own element.
function keepsColours(el) {
  for (let at = el; at; at = at.pseudo ? { ...at, pseudo: undefined } : at.parent) {
    const value = winner(at, ['forced-color-adjust'], highContrast);
    if (value && value !== 'inherit') return value === 'none';
  }
  return false;
}
const main = { tag: 'main' };
const prog = tree(main, { tag: 'table', cls: 'plist', id: 'rows' }, { tag: 'tr', cls: 'prow', attrs: { 'data-pid': 'p' } }, { tag: 'td', cls: 'c-prog' }, { tag: 'div', cls: 'prog' });
const rail = { tag: 'div', cls: 'merged-track', parent: prog };
const dense = { tag: 'div', cls: 'bar-sq dense', parent: prog };
const few = { tag: 'div', cls: 'bar-sq', parent: prog };
const states = ['m', 'r', 'w', 'q', 'o', 'u'];

test('the progress bars keep their colours in high contrast mode', () => {
  assert.ok(keepsColours(rail), 'the rail behind the merged share');
  assert.ok(keepsColours({ tag: 'i', parent: rail }), 'the merged share');
  for (const state of states) {
    assert.ok(keepsColours(tree({ ...dense }, { tag: 'span', cls: 'bin' }, { tag: 'i', cls: 'slice ' + state })), 'column state ' + state);
    assert.ok(keepsColours({ tag: 'button', cls: 'sq ' + state, attrs: { 'data-ref': 'p/t' }, pseudo: 'before', parent: few }), 'task square ' + state);
  }
});

test('the legend and the task list markers keep their colours too', () => {
  const legend = tree(main, { tag: 'div', cls: 'toolbar' }, { tag: 'span', cls: 'legend' });
  const row = tree({ tag: 'aside', cls: 'dock on', id: 'dock' }, { tag: 'ul', cls: 'rows' }, { tag: 'li' });
  for (const state of states) {
    assert.ok(keepsColours({ tag: 'i', cls: 'lg ' + state, parent: legend }), 'legend ' + state);
    assert.ok(keepsColours({ tag: 'span', cls: 'dot ' + state, parent: row }), 'marker ' + state);
  }
});

test('text, buttons and focus outlines still follow the visitor\'s system colours', () => {
  for (const el of [
    { tag: 'div', cls: 'progress-text num', parent: prog },
    { tag: 'button', cls: 'sq o', attrs: { 'data-ref': 'p/t' }, parent: few },
    { tag: 'input', cls: 'scrub', attrs: { type: 'range' }, parent: dense },
    { tag: 'button', cls: 'btn primary sm', parent: prog.parent },
    { tag: 'p', cls: 'desc', parent: prog.parent },
  ]) assert.ok(!keepsColours(el), el.cls + ' must not opt out');
});
