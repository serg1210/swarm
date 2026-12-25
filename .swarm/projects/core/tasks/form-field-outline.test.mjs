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

// Custom properties are read from every rule: this page only sets colours on :root.
const vars = new Map([...css.matchAll(/(--[\w-]+)\s*:\s*([^;}]+)/g)].map(m => [m[1], m[2].trim()]));
const resolve = value => {
  for (let i = 0; i < 10 && /var\(/.test(value); i++) value = value.replace(/var\((--[\w-]+)[^()]*\)/g, (_, name) => vars.get(name) ?? '');
  return value;
};
function rgb(value) {
  const hex = /#([0-9a-f]{3,8})\b/i.exec(resolve(value))?.[1];
  assert.ok(hex && [3, 6].includes(hex.length), 'an opaque #rgb or #rrggbb colour, got: ' + value);
  return (hex.length === 3 ? [...hex].map(ch => ch + ch) : hex.match(/../g)).map(pair => parseInt(pair, 16) / 255);
}
const luminance = value => {
  const [r, g, b] = rgb(value).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
function contrast(one, two) {
  const [dark, light] = [luminance(one), luminance(two)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}
const narrow = query => /max-width/.test(query);
const border = el => winner(el, ['border', 'border-color'], narrow);

const main = { tag: 'main' };
const form = { tag: 'form', cls: 'add', id: 'add-form' };
const field = tree({ tag: 'dialog', cls: 'dlg', id: 'modal' }, { tag: 'div', cls: 'dlg-in', id: 'modal-body' }, { tag: 'div', cls: 'field' });
const fields = {
  'Add a project': tree(main, form, { tag: 'input', id: 'add-url', attrs: { type: 'text' } }),
  'Volunteer goal': tree(main, form, { tag: 'input', id: 'project-goal', attrs: { type: 'text' } }),
  'Search projects and tasks': tree(main, { tag: 'div', cls: 'project-filter' }, { tag: 'input', id: 'project-search', attrs: { type: 'search' } }),
  'Sort by': tree(main, { tag: 'div', cls: 'toolbar' }, { tag: 'div', cls: 'mobile-sort' }, { tag: 'select', id: 'sort-by' }),
  'What would you improve?': { tag: 'input', id: 'idea', attrs: { required: '' }, parent: field },
  'Who would it help and why?': { tag: 'textarea', id: 'reason', parent: field },
};

test('every form field has an outline with at least 3:1 contrast', () => {
  for (const [label, el] of Object.entries(fields)) {
    for (const behind of ['#ffffff', 'var(--color-bg)']) {
      const ratio = contrast(border(el), behind);
      assert.ok(ratio >= 3, `${label}: border ${resolve(border(el))} on ${resolve(behind)} is ${ratio.toFixed(2)}:1`);
    }
  }
});

test('panels and quiet buttons keep their light outline', () => {
  for (const el of [tree(main, { tag: 'section', cls: 'box' }), tree(main, { tag: 'button', cls: 'btn quiet sm' }), tree(main, { tag: 'table', cls: 'plist' })]) {
    assert.ok(contrast(border(el), '#ffffff') < 1.6, 'decorative border stays light: ' + el.cls);
  }
});
