import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { BOOST_MAX_USD, parseBoostUsd, parseBoostAmount, nextRunBudget } from '../../../../src/boost.mjs';
import { nextOffers } from '../../../../src/offers.mjs';

const root = new URL('../../../../', import.meta.url).pathname;

test('any amount up to the new limit', () => {
  assert.equal(BOOST_MAX_USD, 500);
  for (const [v, n] of [['1', 1], ['20', 20], [75, 75], ['120.5', 120.5], ['500', 500]]) assert.equal(parseBoostUsd(v), n);
  assert.throws(() => parseBoostUsd('500.01'), (e) => e instanceof RangeError && e.message.includes('500') && e.message.includes('--unlimited'));
  for (const bad of [undefined, '', 'five', '0', '-3', 'NaN', true]) assert.throws(() => parseBoostUsd(bad), RangeError, String(bad));
});

test('an amount or no limit, never both', () => {
  assert.deepEqual(parseBoostAmount({ usd: '20' }), { unlimited: false, totalUsd: 20 });
  assert.deepEqual(parseBoostAmount({ unlimited: true }), { unlimited: true, totalUsd: Infinity });
  assert.deepEqual(parseBoostAmount({ unlimited: 'true' }), { unlimited: true, totalUsd: Infinity });
  for (const bad of [{}, { usd: '5', unlimited: true }]) {
    assert.throws(() => parseBoostAmount(bad), (e) => e instanceof RangeError && e.message.includes('--usd') && e.message.includes('--unlimited'), JSON.stringify(bad));
  }
});

test('no limit still runs one capped run at a time', () => {
  assert.equal(nextRunBudget(Infinity, 0, { perRunCap: 3 }), 3);
  assert.equal(nextRunBudget(Infinity, 1234.56, { perRunCap: 6 }), 6);
});

test('the boost offer lets the volunteer pick', () => {
  const briefing = {
    quota: { go: false },
    next: { project: 'serg1210/swarm#core', projectName: 'Swarm core', task: 'core/x', title: 'X' },
    projects: [],
  };
  const boost = nextOffers({ briefing }).find((o) => o.kind === 'boost');
  assert.ok(boost, 'there is a boost offer');
  assert.ok(!boost.label.includes('$'), `label "${boost.label}" names no fixed amount`);
  assert.match(boost.label, /Swarm core/);
  assert.ok(Array.isArray(boost.choices) && boost.choices.length >= 4);
  const usd = boost.choices.map((c) => c.action?.args?.boost_usd).filter((n) => n !== undefined);
  for (const n of [5, 20, 50]) assert.ok(usd.includes(n), `$${n} offered`);
  const unlimited = boost.choices.filter((c) => c.action?.args?.boost_unlimited === true);
  assert.equal(unlimited.length, 1);
  assert.match(unlimited[0].label, /no limit/i);
  for (const c of boost.choices) {
    assert.equal(c.action.tool, 'swarm_donate');
    assert.equal(c.action.args.repo, 'serg1210/swarm');
    assert.equal(c.action.args.project, 'core');
    assert.ok(!('boost_usd' in c.action.args && 'boost_unlimited' in c.action.args), 'never both');
  }
});

test('swarm boost refuses bad combinations before touching anything', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-boost-any-'));
  const cases = [
    [['boost'], /--unlimited/],
    [['boost', '--usd', '600'], /--unlimited/],
    [['boost', '--usd', '5', '--unlimited'], /--unlimited/],
  ];
  for (const [args, msg] of cases) {
    const res = spawnSync(process.execPath, [path.join(root, 'bin', 'swarm.mjs'), ...args], { encoding: 'utf8', env: { ...process.env, SWARM_HOME: home, SWARM_REPO: '/nonexistent/repo' }, timeout: 20000 });
    assert.notEqual(res.status, 0, args.join(' '));
    assert.match(res.stdout + res.stderr, msg, args.join(' '));
  }
  assert.deepEqual(fs.readdirSync(home), [], 'nothing was written');
});

test('the connector and the skill know about no-limit boosts', () => {
  const mcp = fs.readFileSync(path.join(root, 'src', 'mcp.mjs'), 'utf8');
  assert.match(mcp, /boost_unlimited/);
  const skill = fs.readFileSync(path.join(root, 'plugin', 'skills', 'swarm', 'SKILL.md'), 'utf8');
  assert.match(skill, /No limit/);
  assert.ok(!/at\s+most \$50/.test(skill), 'the old $50 limit is gone from the skill');
});
