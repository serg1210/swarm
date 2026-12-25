import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanPlanLine } from '../../../../src/plan-line.mjs';

const repo = 'serg1210/swarm';
const home = 'https://github.com/' + repo;
const check = (text) => cleanPlanLine(text, { repo });
const up = (n, dots = '..') => ('/' + dots).repeat(n);
const inside = (link) => {
  const { origin, pathname } = new URL(link);
  return origin === 'https://github.com' && (pathname === '/' + repo || pathname.startsWith('/' + repo + '/'));
};

// Characters that a link may contain but that a narrow pattern could stop at.
const STOPS = [';', ':', ',', "'", '(', ')', '|', '{', '^', '\u00e9', '\u2019'];
const FOREIGN = STOPS.flatMap((c) => [
  home + c + 'x' + up(2) + '/evil/repo',
  home + '/issues/1' + c + 'x' + up(4) + '/evil/repo',
  home + '/a' + c + 'b' + up(3, '%2e%2e') + '/evil/repo',
  home + '/a' + c + 'b' + up(3, '%2E.') + '/evil/repo/issues/1',
]).concat([
  home + '/issues;x' + up(2, '%2e%2e'), // the owner's page, not the repository
  home + ';x/issues/1',
  home + up(2) + '/evil/repo',
  home + '/..',
  home + '/issues/../..',
]);

test('a link that resolves outside the repository is refused', () => {
  for (const link of FOREIGN) {
    assert.equal(inside(link), false, 'fixture must be foreign: ' + link);
    for (const text of [link, `See ${link} first`, `Fix it (${link}).`, `See ${home}/issues/1 and ${link}`]) {
      assert.deepEqual(check(text), { ok: false, line: '' }, text);
    }
  }
});

test('links to the own repository and ordinary lines still pass unchanged', () => {
  const links = [home, home + '/', home + '/issues/157', home + '/pull/399/files', home + '/blob/main/src/first.mjs#L10',
    home + '/issues?q=is%3Aopen', 'https://github.com/Serg1210/Swarm/issues/3'];
  for (const link of links) {
    assert.equal(inside(link.toLowerCase()), true, link);
    for (const text of [link, `See ${link} first`, `See ${link}.`, `See ${link}, then fix it`, `See ${link}; then fix it`,
      `See ${link}: it fails`, `Fix the count (see ${link}).`, `Read "${link}" first`, `See ${link} and ${home}/issues/2`]) {
      assert.deepEqual(check(text), { ok: true, line: text }, text);
    }
  }
  for (const text of ['Fix ../src/util.mjs; then its test', "Don't retry (a check) that can't pass", 'Fix #12 and serg1210/swarm#13']) {
    assert.deepEqual(check(text), { ok: true, line: text }, text);
  }
});
