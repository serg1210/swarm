import test from 'node:test';
import assert from 'node:assert/strict';
import { projectSearch } from '../../../../site/search.mjs';

const projects = ['alice', 'bob'].map((owner) => ({
  key: owner + '/app#core', repo: owner + '/app', name: owner === 'alice' ? 'Swarm' : 'Paint',
  tasks: [{ ref: 'core/fix', title: owner === 'alice' ? 'Improve screenshots' : 'Repaint', outcome: 'Updated' }],
}));

function page() {
  const input = { value: '', addEventListener(type, cb) { this[type] = cb; } };
  const status = {};
  const rows = projects.map((p) => ({ dataset: { pid: p.key } }));
  projectSearch(input, status, { querySelectorAll: () => rows }, { querySelectorAll: () => [], querySelector: () => null },
    async () => { throw Error('offline'); }).update(projects, []);
  return (q) => { input.value = q; input.input(); return { status: status.textContent, visible: rows.map((r) => !r.hidden) }; };
}

test('words can match different fields and need not be adjacent', () => {
  const search = page();
  assert.deepEqual(search('swarm screenshots'), { status: '1 project', visible: [true, false] });
  assert.deepEqual(search('improve  screenshots'), { status: '1 project', visible: [true, false] });
  assert.deepEqual(search('SCREENSHOTS alice/app'), { status: '1 project', visible: [true, false] });
});

test('every word must match', () => {
  const search = page();
  assert.deepEqual(search('swarm repaint'), { status: 'No matching projects', visible: [false, false] });
  assert.deepEqual(search('core/fix'), { status: '2 projects', visible: [true, true] });
});
