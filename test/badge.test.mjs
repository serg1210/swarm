import test from 'node:test';
import assert from 'node:assert/strict';
import { badgeSvg } from '../src/badge.mjs';

const width = (svg) => Number(/^<svg[^>]*\swidth="(\d+(?:\.\d+)?)"/.exec(svg)?.[1]);

test('badgeSvg shows the counts with a default label, a title and an accessible label', () => {
  const svg = badgeSvg({ tasks: 12, workers: 3 });
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"[^>]* role="img" aria-label="swarm: 12 tasks, 3 workers">/);
  assert.match(svg, /<title>swarm: 12 tasks, 3 workers<\/title>/);
  assert.match(svg, /<text[^>]*>swarm<\/text>/);
  assert.match(svg, /<text[^>]*>12 tasks, 3 workers<\/text>/);
  assert.match(svg, /<\/svg>$/);
});

test('badgeSvg uses singular forms for exactly one', () => {
  assert.match(badgeSvg({ tasks: 1, workers: 1 }), /<text[^>]*>1 task, 1 worker<\/text>/);
  assert.match(badgeSvg({ tasks: 0, workers: 2 }), /<text[^>]*>0 tasks, 2 workers<\/text>/);
  assert.match(badgeSvg({ tasks: 2, workers: 1 }), /<text[^>]*>2 tasks, 1 worker<\/text>/);
});

test('badgeSvg grows with the message and with the label', () => {
  const small = width(badgeSvg({ tasks: 1, workers: 1 }));
  assert.ok(small > 0);
  assert.ok(width(badgeSvg({ tasks: 1234567, workers: 1 })) > small);
  assert.ok(width(badgeSvg({ label: 'a much longer label', tasks: 1, workers: 1 })) > small);
});

test('badgeSvg escapes the label everywhere and loads nothing external', () => {
  const svg = badgeSvg({ label: 'a<b&"c">', tasks: 2, workers: 2 });
  const escaped = 'a&lt;b&amp;&quot;c&quot;&gt;';
  assert.ok(!svg.includes('a<b'));
  assert.equal(svg.split(escaped).length - 1, 3); // aria-label, title and text
  assert.ok(svg.includes(`aria-label="${escaped}: 2 tasks, 2 workers"`));
  assert.ok(!/<script|<image|<foreignObject|href=|url\(/i.test(svg));
  // The namespace is the only address in the document.
  assert.deepEqual(svg.match(/https?:\/\/[^"\s]+/g), ['http://www.w3.org/2000/svg']);
});

test('badgeSvg rejects counts that are not non-negative integers', () => {
  for (const bad of [-1, 1.5, '3', null, undefined, NaN, Infinity]) {
    assert.throws(() => badgeSvg({ tasks: bad, workers: 1 }), TypeError);
    assert.throws(() => badgeSvg({ tasks: 1, workers: bad }), TypeError);
  }
  assert.throws(() => badgeSvg(), TypeError);
});
