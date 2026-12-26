import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as settle } from 'node:timers/promises';
import { projectSearch } from '../site/search.mjs';

const projects = [
  { key: 'alice/app#core', repo: 'alice/app', name: 'Swarm', tasks: [{ ref: 'core/shots', title: 'Improve screenshots', outcome: 'Updated' }] },
  { key: 'bob/app#core', repo: 'bob/app', name: 'Paint', tasks: [{ ref: 'core/walls', title: 'Repaint', outcome: 'Updated' }] },
];
const listings = [{ repo: 'dana/proposed', number: 3, description: 'Weather maps', summary: 'Offline tiles' }];

function page(load = async () => { throw Error('offline'); }) {
  const input = { value: '', addEventListener(type, cb) { this[type] = cb; } };
  const status = {}, heading = {};
  const rows = projects.map(p => ({ dataset: { pid: p.key } }));
  const community = listings.map(p => ({ querySelector: () => ({ dataset: { repository: p.repo } }) }));
  projectSearch(input, status, { querySelectorAll: () => rows },
    { querySelectorAll: () => community, querySelector: () => ({ closest: () => heading }) }, load).update(projects, listings);
  return q => {
    input.value = q;
    input.input();
    return { status: status.textContent, visible: [...rows, ...community].map(r => !r.hidden), heading: !heading.hidden };
  };
}

test('words match across fields in any order, case and spacing', () => {
  const search = page();
  const alice = { status: '1 project', visible: [true, false, false], heading: false };
  for (const q of ['swarm screenshots', 'SCREENSHOTS Swarm', 'improve  screenshots', ' improve\tscreenshots ', 'alice/app core/shots'])
    assert.deepEqual(search(q), alice, q);
});

test('a suggested listing matches across its own fields and keeps its heading', () => {
  assert.deepEqual(page()('tiles weather dana'), { status: '1 project', visible: [false, false, true], heading: true });
});

test('one missing word hides the project, even when another project has it', () => {
  const none = { status: 'No matching projects', visible: [false, false, false], heading: false };
  const search = page();
  assert.deepEqual(search('swarm repaint'), none);
  assert.deepEqual(search('swarm screenshots missing'), none);
  assert.deepEqual(search('core/ updated'), { status: '2 projects', visible: [true, true, false], heading: false });
  assert.deepEqual(search('   '), { status: '', visible: [true, true, true], heading: true });
});

test('the fuzzy index still receives the whole query', async () => {
  const queries = [];
  const search = page(async () => ({ default: class { search(q) { queries.push(q); return []; } } }));
  search('swarm  screenshots');
  await settle();
  assert.deepEqual(queries, ['swarm  screenshots']);
});
