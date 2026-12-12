import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeSuggestion, parseArgs } from '../src/cli.mjs';

test('manual merge offers one optional next step using only the project id', () => {
  const hint = mergeSuggestion('tool-2/private-task', parseArgs(['merge', '83']));
  assert.match(hint, /tool-2\?/);
  assert.match(hint, /different issue and a reviewer/);
  assert.equal(hint.match(/swarm new-task --help/g)?.length, 1);
  assert.doesNotMatch(hint, /private-task|83|[\r\n]/);
});

test('merge suggestions stay out of machine output, dry runs and malformed refs', () => {
  for (const flag of ['--json', '--dry-run']) {
    assert.equal(mergeSuggestion('demo/fix', parseArgs(['merge', 'demo/fix', flag])), null);
  }
  for (const ref of ['one', '/fix', 'demo/other/fix', 'demo\nmore/fix', 'bad;id/task', '@name/fix']) {
    assert.equal(mergeSuggestion(ref), null);
  }
});
