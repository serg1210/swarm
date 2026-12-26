import test from 'node:test';
import assert from 'node:assert/strict';
import { setupPull } from '../../../../src/adopt-kit.mjs';

const preview = {
  repo: 'org/game', repositoryId: 77, base: 'a'.repeat(40), permission: 'ADMIN',
  checks: [{ name: 'npm', run: 'npm test' }],
  candidates: [{ issue: 9, url: 'https://github.com/org/game/issues/9', status: 'draft', title: 'Light the lamps' }],
};
const pin = 'b'.repeat(40);
const cases = [
  setupPull(preview, pin),
  setupPull({ ...preview, candidates: [] }, pin),
  setupPull(preview, pin, { solo: true }),
];
const items = (body) => body.split('\n').filter((l) => l.startsWith('- [ ] '));

test('the setup checklist asks for a vision and a first milestone, before the tasks', () => {
  for (const pull of cases) {
    for (const body of [pull.body, pull.bodyCommitted]) {
      const list = items(body);
      const asks = list.filter((l) => l.includes('`vision`'));
      assert.equal(asks.length, 1, 'one checklist item must ask for the vision');
      assert.ok(asks[0].includes('`milestones`') && asks[0].includes('`benefit`'), 'it asks for a milestone and what it gives users');
      const at = list.indexOf(asks[0]);
      const manifest = list.findIndex((l) => l.includes('the test command'));
      const tasks = list.findIndex((l) => /Finish the draft tasks|Add a first task/.test(l));
      assert.ok(manifest >= 0 && manifest < at, 'after the project.json item');
      assert.ok(tasks > at, 'before the item about tasks');
    }
  }
});

test('setup never invents a vision or a milestone', () => {
  for (const pull of cases) {
    const manifest = JSON.parse(pull.files['.swarm/projects/core/project.json']);
    assert.equal(manifest.vision, undefined);
    assert.equal(manifest.milestones, undefined);
    assert.deepEqual(manifest.verify, preview.checks);
  }
});

test('the other steps stay on the checklist', () => {
  for (const pull of cases) {
    for (const body of [pull.body, pull.bodyCommitted]) {
      for (const part of ['--require-checks', 'swarm sync --repo org/game', 'propose the listing', 'README.md and AGENTS.md']) {
        assert.ok(items(body).some((l) => l.includes(part)), part);
      }
    }
  }
});
