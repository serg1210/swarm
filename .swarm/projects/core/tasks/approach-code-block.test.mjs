import test from 'node:test';
import assert from 'node:assert/strict';
import { approachOf, buildReport, reportMarkdown } from '../../../../src/report.mjs';

/** The fence still open at the end of a Markdown text, or null. */
function openFence(text) {
  let open = null;
  for (const line of text.split('\n')) {
    const m = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
    if (!m) continue;
    if (!open) open = m[1];
    else if (m[1][0] === open[0] && m[1].length >= open.length && !m[2].trim()) open = null;
  }
  return open;
}

test('a comment in a code block does not end the approach', () => {
  for (const [open, close] of [['```sh', '```'], ['~~~python', '~~~'], ['````md', '````']]) {
    const text = `Reused the parser.\n\n${open}\n# run the tests\nnode --test\n${close}\n\nTested on Node 22.`;
    assert.equal(approachOf(`Done.\n\n## Approach\n${text}\n\n## Notes\nother`), text);
  }
});

test('a shorter or different fence inside a block does not close it', () => {
  const text = 'Wrote docs.\n````md\n```sh\n# one\n```\n~~~\n# two\n````\nChecked by hand.';
  assert.equal(approachOf(`## Approach\n${text}\n# Next\nother`), text);
});

test('the approach never leaves a code block open', () => {
  const long = approachOf(`## Approach\nUsed a table.\n\`\`\`js\n${'const row = 1;\n'.repeat(300)}\`\`\`\nDone.`);
  assert.ok(long.length <= 1500, `${long.length} characters`);
  assert.ok(long.length > 1400, `only ${long.length} characters kept`);
  assert.equal(openFence(long), null, 'cut inside a block');
  const forgotten = approachOf('## Approach\nUsed a table.\n~~~~\n# never closed');
  assert.ok(forgotten.includes('# never closed'));
  assert.equal(openFence(forgotten), null, 'never closed by the agent');
  const body = reportMarkdown(buildReport({ summary: '## Approach\nRan it.\n```sh\n# check\nnode x\n```' })).join('\n');
  assert.ok(body.includes('node x'));
  assert.equal(openFence(body), null, 'pull request text');
});

test('approaches without a code block are unchanged', () => {
  assert.equal(approachOf('x\n## Approach\nA\nB\n### Tests\nT'), 'A\nB');
  assert.equal(approachOf('## Approach\n```\nx\n```\n## Next\nB'), '```\nx\n```');
  assert.equal(approachOf('## Approach\nUse `a` and ``b``.\n# Next'), 'Use `a` and ``b``.');
  assert.equal(approachOf('## Approach\nRead /home/ann/x.mjs.'), 'Read ~/x.mjs.');
  assert.equal(approachOf('## Approach\n\n## Next'), null);
  assert.equal(approachOf('No heading'), null);
  assert.equal(approachOf('## Approach\n' + 'a'.repeat(2000)), 'a'.repeat(1500));
});
