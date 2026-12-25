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

const underlined = el => /\bunderline\b/.test(winner(el, ['text-decoration', 'text-decoration-line']) || '');
const body = { tag: 'body' }, main = { tag: 'main' }, a = { tag: 'a', attrs: { href: '#' } };

test('links in running text are underlined, not only coloured', () => {
  const places = {
    'the page footer': tree(body, main, { tag: 'footer' }, { tag: 'p' }, a),
    'the requirements list': tree(body, main, { tag: 'details', cls: 'need', id: 'requirements' }, { tag: 'ul' }, { tag: 'li' }, a),
    'the install steps': tree(body, main, { tag: 'div', cls: 'ipanel', id: 'p-desk' }, { tag: 'p' }, a),
    'an activity line': tree(body, main, { tag: 'ul', cls: 'feed', id: 'feed' }, { tag: 'li' }, { tag: 'span', cls: 'what' }, a),
    'a message in the project panel': tree(body, { tag: 'aside', cls: 'dock on', id: 'dock' }, { tag: 'p', cls: 'pad' }, a),
  };
  for (const [place, el] of Object.entries(places)) assert.ok(underlined(el), 'the link in ' + place + ' has no underline');
});

test('links that already have an underline keep it', () => {
  assert.ok(underlined(tree(body, main, { tag: 'div', cls: 'welcome' }, { tag: 'section', id: 'help' }, { tag: 'p' }, a)));
});

test('navigation and button-shaped links stay plain', () => {
  const button = { ...a, cls: 'btn quiet sm' };
  assert.ok(!underlined(tree(body, { tag: 'header', cls: 'top' }, { tag: 'div' }, a)), 'header');
  assert.ok(!underlined(tree(body, { tag: 'div', cls: 'bar' }, { tag: 'div' }, a)), 'status bar');
  assert.ok(!underlined(tree(body, main, { tag: 'table', cls: 'plist' }, { tag: 'td', cls: 'c-act' }, button)), 'table button');
  assert.ok(!underlined(tree(body, { tag: 'aside', id: 'dock' }, { tag: 'p' }, button)), 'button inside a paragraph');
});
