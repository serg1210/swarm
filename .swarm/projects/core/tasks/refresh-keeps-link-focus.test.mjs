import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const page = readFileSync(new URL('../../../../site/index.html', import.meta.url), 'utf8');
function source(name) {
  const start = page.indexOf('function ' + name + '(');
  assert.ok(start > 0, name + ' is still a function of the page');
  let end = page.indexOf('{', page.indexOf(')', start)) + 1;
  for (let depth = 1; depth; end++) depth += page[end] === '{' ? 1 : page[end] === '}' ? -1 : 0;
  return page.slice(start, end);
}

/** Just enough of a document for put(): containers whose innerHTML is a flat list of links and buttons. */
function board() {
  const boxes = {};
  const doc = { body: { isConnected: true, id: '', getAttribute: () => null, hasAttribute: () => false, matches: () => false, closest: () => null } };
  doc.activeElement = doc.body;
  const unescape = s => s.replaceAll('&quot;', '"').replaceAll('&amp;', '&');
  function element(tag, attributes, text, box) {
    const attrs = Object.fromEntries([...attributes.matchAll(/([\w-]+)="([^"]*)"/g)].map(m => [m[1], unescape(m[2])]));
    const el = {
      localName: tag, tagName: tag.toUpperCase(), textContent: text, id: attrs.id || '', isConnected: true, parentElement: box,
      getAttribute: name => attrs[name] ?? null, hasAttribute: name => name in attrs,
      matches: list => list.split(/,(?![^[]*\])/).some(one => {
        const m = /^\s*([\w-]*)((?:\[[^\]]+\])*)\s*$/.exec(one);
        assert.ok(m, 'this small document only knows selectors such as a[href="…"], not ' + one);
        return (!m[1] || m[1] === tag) && [...m[2].matchAll(/\[([\w-]+)(?:=(["']?)(.*?)\2)?\]/g)]
          .every(([, name, , value]) => name in attrs && (value === undefined || attrs[name] === value.replace(/\\(.)/g, '$1')));
      }),
      closest: selector => el.matches(selector) ? el : null,
      contains: other => other === el,
      focus() { if (el.isConnected) doc.activeElement = el; },
    };
    if ('href' in attrs) el.href = new URL(attrs.href, 'https://serg1210.github.io/swarm/').href;
    return el;
  }
  const $ = id => boxes[id] ??= (() => {
    let html = '', items = [];
    const box = {
      id, isConnected: true,
      get innerHTML() { return html; },
      set innerHTML(next) {
        for (const el of items) { el.isConnected = false; if (doc.activeElement === el) doc.activeElement = doc.body; }
        html = next;
        items = [...next.matchAll(/<(a|button)\b([^>]*)>(.*?)<\/\1>/g)].map(m => element(m[1], m[2], m[3], box));
      },
      contains: el => el === box || items.includes(el),
      querySelectorAll: selector => items.filter(el => el.matches(selector)),
      querySelector: selector => items.find(el => el.matches(selector)) ?? null,
      getElementsByTagName: tag => items.filter(el => el.localName === tag),
    };
    return box;
  })();
  const CSS = { escape: s => String(s).replace(/[^\w-]/g, '\\$&') };
  const context = vm.createContext({ $, document: doc, CSS });
  vm.runInContext(`const shown = {}; let restoringFocus = false;\n${source('restoreFocus')}\n${source('put')}\nglobalThis.put = put;`, context);
  return { $, doc, put: context.put };
}

const link = (href, text) => `<li><a href="${href}">${text}</a></li>`;
const pull = n => 'https://github.com/serg1210/swarm/pull/' + n;

test('a refresh that redraws a list keeps focus on the same link', () => {
  const { $, doc, put } = board();
  put('feed', link(pull(7), '#7') + link(pull(5), '#5'));
  $('feed').querySelectorAll('a')[1].focus();
  assert.equal(doc.activeElement.textContent, '#5');
  // A new event arrives above it, so the position of the link changes.
  put('feed', link(pull(8), '#8') + link(pull(7), '#7') + link(pull(5), '#5 merged'));
  assert.equal(doc.activeElement.textContent, '#5 merged', 'focus must not fall back to the page body');
  assert.equal(doc.activeElement.isConnected, true);
});

test('an address with a query string is matched exactly', () => {
  const { $, doc, put } = board();
  const list = 'https://github.com/serg1210/swarm/pulls?q=is%3Apr&amp;page=';
  put('repo-pulls', link(list + 1, 'one') + link(list + 2, 'two'));
  $('repo-pulls').querySelectorAll('a')[1].focus();
  put('repo-pulls', link(list + 1, 'one') + link(list + 2, 'two, updated'));
  assert.equal(doc.activeElement.textContent, 'two, updated');
});

test('a refresh never takes focus from somewhere else or gives it to a different link', () => {
  const { $, doc, put } = board();
  put('feed', link(pull(7), '#7'));
  put('fame', link(pull(7), 'elsewhere'));
  const outside = $('fame').querySelector('a');
  outside.focus();
  put('feed', link(pull(8), '#8') + link(pull(7), '#7'));
  assert.equal(doc.activeElement, outside, 'focus outside the list stays where it is');
  $('feed').querySelectorAll('a')[1].focus();
  put('feed', link(pull(8), '#8'));
  assert.notEqual(doc.activeElement.textContent, '#8', 'a link that is gone is not replaced by another one');
});

test('unchanged markup is not drawn again', () => {
  const { $, put } = board();
  put('feed', link(pull(7), '#7'));
  const before = $('feed').querySelector('a');
  put('feed', link(pull(7), '#7'));
  assert.equal($('feed').querySelector('a'), before);
});
