import test from 'node:test';
import assert from 'node:assert/strict';
import { nextDelivery } from '../../../../src/delivery-route.mjs';

const tasks = ['a','b'], after = { b: ['a'] };
const row = (id, state, eligible = false) => ({ id, state, size: 'S', eligible });
const route = (rows, patch = {}) => nextDelivery({ tasks, after, rows, phase: 'building',
  fresh: true, budgetLeft: true, repairs: {}, ...patch });

test('a dependency wins over a tempting open task outside this release', () => {
  const open = [row('other','open'), row('b','open'), row('a','open')];
  assert.equal(route(open).action, 'build');
  assert.equal(route(open).id, 'a');
  assert.equal(route(open, { requested: 'b' }).action, 'wait');
  assert.equal(route(open, { fresh: false }).action, 'wait');
  assert.equal(route(open, { requested: 'other' }).action, 'wait');
  assert.equal(route([{id:'a',size:'L',state:'open'},open[1]]).action, 'wait');
  assert.equal(route([row('a','unpublished'),open[1]]).action, 'wait');
  assert.equal(route(open.slice(0,2)).action, 'wait');
  assert.equal(route([row('a','working'),row('b','open')]).action, 'wait');
  assert.equal(route([row('a','review'),row('b','open')]).action, 'wait');
  assert.equal(route([row('a','review',true),row('b','open')]).action, 'review');
  assert.equal(route([row('a','done'),row('b','open')]).id, 'b');
});

test('completed code hands off, failed checks have a hard limit', () => {
  const rows = tasks.map(id => row(id, 'done'));
  for (const [phase, action] of [['verifying','verify'],['publishing','publish'],['available','done']]) {
    assert.equal(route(rows, {phase}).action, action);
  }
  assert.equal(route(rows, { phase:'verifying', failed:'paste', repairs:{paste:1} }).action, 'repair-request');
  assert.equal(route(rows, { phase:'verifying', failed:'paste', repairs:{paste:2} }).action, 'stop');
  assert.equal(route([row('a','open')], { budgetLeft:false }).action, 'stop');
});
