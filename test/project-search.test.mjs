import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as settle } from 'node:timers/promises';
import { projectSearch } from '../site/search.mjs';

const projects = ['alice', 'bob'].map(owner => Object.freeze({
  key: owner + '/app#core', repo: owner + '/app', name: owner,
  tasks: [{ ref: 'core/fix', title: owner === 'alice' ? 'Improve screenshots' : 'Repaint', outcome: 'Updated' }],
}));

function page(load) {
  const input = { value: '', addEventListener(type, cb) { this[type] = cb; } };
  const status = {};
  const rows = projects.map(p => ({ dataset: { pid: p.key } }));
  const search = projectSearch(input, status, { querySelectorAll: () => rows },
    { querySelectorAll: () => [], querySelector: () => null }, load);
  search.update(projects, []);
  return {
    search, status,
    type(q) { input.value = q; input.input(); },
    visible: () => rows.map(r => !r.hidden),
  };
}

test('offline fallback matches project and task text, counts the matches and resets', async () => {
  let loads = 0;
  const p = page(async () => { loads++; throw Error('offline'); });
  assert.equal(loads, 0);
  p.type(' Screenshots ');
  await settle();
  assert.deepEqual(p.visible(), [true, false]);
  assert.equal(p.status.textContent, '1 project');
  p.type('core/fix');
  assert.deepEqual(p.visible(), [true, true]);
  assert.equal(p.status.textContent, '2 projects');
  p.type('BOB/app');
  assert.deepEqual(p.visible(), [false, true]);
  p.type('missing');
  assert.deepEqual(p.visible(), [false, false]);
  assert.equal(p.status.textContent, 'No matching projects');
  p.type('');
  assert.deepEqual(p.visible(), [true, true]);
  assert.equal(p.status.textContent, '');
  assert.equal(loads, 1);
});

test('late Fuse load uses the current query and invalidates the index on catalog refresh', async () => {
  let built = 0;
  class Fuse {
    constructor(entries, options) {
      built++;
      this.entries = entries;
      assert.deepEqual(options, { keys: ['fields'], ignoreLocation: true, threshold: 0.32 });
    }
    search(q) {
      assert.equal(q, 'screnshots');
      return this.entries.filter(e => e.fields.includes('Improve screenshots')).map(item => ({ item }));
    }
  }
  const p = page(async () => ({ default: Fuse }));
  p.type('alice');
  p.type('screnshots');
  assert.equal(p.status.textContent, 'No matching projects');
  await settle();
  assert.deepEqual(p.visible(), [true, false]);
  p.search.apply();
  assert.equal(built, 1);
  p.search.update(projects.slice(1), []);
  assert.equal(built, 2);
  assert.equal(p.status.textContent, 'No matching projects');
});

test('a broken fuzzy index still allows literal search and clearing', async () => {
  const p = page(async () => ({ default: class { search() { throw Error('index failed'); } } }));
  p.type('Repaint');
  await settle();
  assert.deepEqual(p.visible(), [false, true]);
  p.type('');
  assert.deepEqual(p.visible(), [true, true]);
});
