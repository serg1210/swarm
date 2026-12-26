import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setupPull } from '../src/adopt-kit.mjs';
import { lintRepo } from '../src/lint.mjs';

const preview = {
  repo: 'org/game', repositoryId: 77, base: 'a'.repeat(40), permission: 'ADMIN',
  checks: [{ name: 'npm', run: 'npm test' }],
  candidates: [{ issue: 9, url: 'https://github.com/org/game/issues/9', status: 'draft', title: 'Light the lamps' }],
};
const pin = 'b'.repeat(40);
const manifestFile = '.swarm/projects/core/project.json';
const items = body => body.split('\n').filter(line => line.startsWith('- [ ] '));

test('the vision and first milestone come second, with or without drafts, workflows or a second maintainer', () => {
  for (const candidates of [preview.candidates, []]) {
    for (const solo of [false, true]) {
      const pull = setupPull({ ...preview, candidates }, pin, { solo });
      for (const body of [pull.body, pull.bodyCommitted]) {
        const list = items(body);
        assert.equal(list.length, 8);
        assert.match(list[0], /the test command/);
        assert.match(list[1], /`vision`.*`milestones`.*`benefit`/);
        assert.match(list[2], candidates.length ? /Finish the draft tasks for #9/ : /Add a first task/);
        assert.equal(list.filter(line => /`vision`|`milestones`/.test(line)).length, 1);
      }
      // Only the maintainer knows these, so setup asks and never fills them in.
      const manifest = JSON.parse(pull.files[manifestFile]);
      assert.ok(!('vision' in manifest) && !('milestones' in manifest));
    }
  }
});

test('a milestone with just the fields the checklist names passes swarm lint', t => {
  const pull = setupPull(preview, pin);
  const taskFile = Object.keys(pull.files).find(name => name.endsWith('.md'));
  const values = { id: 'v1', benefit: 'Players can see at night.', tasks: [path.basename(taskFile, '.md')] };
  const ask = items(pull.body)[1];
  const milestone = Object.fromEntries(Object.entries(values).filter(([key]) => ask.includes('`' + key + '`')));
  const manifest = { ...JSON.parse(pull.files[manifestFile]), vision: 'A world players can explore at night.', milestones: [milestone] };
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-setup-vision-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [name, text] of Object.entries({ ...pull.files, [manifestFile]: JSON.stringify(manifest) })) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), text);
  }
  assert.deepEqual(lintRepo(root), []);
});
