import test from 'node:test';
import assert from 'node:assert/strict';
import { checkBoard, reportLinks, setupHelp } from '../../../../site/help.mjs';

const pairs = [
  ['Shared links open the right task', 'Shared links open the wrong task'],
  ['Taken tasks stop accepting volunteers', 'Taken tasks still accept volunteers'],
  ['Returned tasks become available again', 'Returned tasks stay unavailable'],
  ['Join buttons fit on this screen', 'Join buttons do not fit on this screen'],
];
// Just enough of a page for "Test on my device" and "Copy my result".
function device(fits) {
  const found = new Map();
  const get = (id) => {
    if (!found.has(id)) found.set(id, {
      addEventListener(name, fn) { this[name] = fn; }, focus() {}, select() {},
      replaceChildren(...nodes) { this.children = nodes; },
      getBoundingClientRect: () => ({ width: 100, height: 46, left: 0, right: 100 }),
      scrollWidth: fits ? 100 : 200, clientWidth: 100,
    });
    return found.get(id);
  };
  get('help-actions').querySelectorAll = () => [get('device-check')];
  const copied = [];
  setupHelp({ getElementById: get, createElement: () => ({}), documentElement: { clientWidth: 360 } },
    { clipboard: { writeText: async (value) => copied.push(value) } });
  get('device-check').click();
  return { rows: get('check-list').children.map((li) => li.textContent.replace(/\s+/g, ' ')), async result() {
    await get('send-result').click();
    return copied.pop();
  } };
}

test('a failed layout check says the buttons do not fit, on the page and in the shared result', async () => {
  const page = device(false);
  assert.deepEqual(page.rows, ['✓ ' + pairs[0][0], '✓ ' + pairs[1][0], '✓ ' + pairs[2][0], '× ' + pairs[3][1]]);
  const shared = await page.result();
  assert.match(shared, /My Swarm check failed\. Join buttons do not fit on this screen \(narrow layout\)\./);
  assert.doesNotMatch(shared, /buttons fit/);
});

test('every failed check is summed up as a problem', () => {
  const broken = () => { throw Error('broken'); };
  const summary = reportLinks(checkBoard({ fits: () => false, render: broken }), false).summary;
  for (const [label, problem] of pairs) {
    assert.ok(summary.includes(problem), problem);
    assert.ok(!summary.includes(label), label);
  }
  assert.match(summary, /wide layout/);
});

test('passed checks and GitHub reports keep their wording', async () => {
  const page = device(true);
  assert.deepEqual(page.rows, pairs.map(([label]) => '✓ ' + label));
  assert.match(await page.result(), /All 4 Swarm checks passed/);
  const results = checkBoard({ fits: () => false });
  assert.deepEqual(results.map((r) => [r.label, r.pass]), pairs.map(([label], i) => [label, i < 3]));
  const report = reportLinks(results, true);
  assert.equal(new URL(report.draft).searchParams.get('title'), '[Board check] ' + pairs[3][0]);
  assert.ok(new URL(report.existing).searchParams.get('q').includes(pairs[3][0]));
  assert.ok(report.body.includes('- ' + pairs[3][0]));
});
