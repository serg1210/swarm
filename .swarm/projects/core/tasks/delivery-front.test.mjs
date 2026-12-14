import test from 'node:test';
import assert from 'node:assert/strict';
import { projectLayers } from '../../../../site/project-list.mjs';

const url = 'https://example.org/pilot';
function view(phase, open = false, fresh = true) {
  const available = phase === 'available';
  const tasks = [{ ref:'core/demo', title:'Demo', state:open ? 'o' : 'm' }];
  const ms = { id:'p', title:'Pilot', benefit:'Copy <one> version', tasks, complete:!open,
    done:open ? 0 : 1, total:1, delivery:{ phase, passed:available ? 3 : 2, total:3,
      dueAt:'2027-01-10T12:00:00Z', url:available ? url : null,
      availableAt:available ? '2027-01-09T12:00:00Z' : null, nextRef:open ? 'core/demo' : null } };
  return projectLayers({id:'core', name:'Core', repo:'serg1210/swarm', tasks, milestones:[ms],
    current:ms, open:Number(open), review:0, working:0, availabilityKnown:fresh}, {active:'Versions'});
}

test('the active view can help with this task only, then exposes the real result', () => {
  const building = view('building', true);
  assert.match(building, /Help build/i);
  assert.match(building, /\?task=core(?:\/|%2F)demo/i);
  assert.doesNotMatch(building, /Copy <one>/);
  assert.doesNotMatch(view('building', true, false), /Help build|\?task=core/i);
  for (const phase of ['verifying','publishing']) {
    const html = view(phase);
    assert.match(html, new RegExp(phase,'i'));
    assert.doesNotMatch(html, /Shipped|Open release|Help build/i);
  }
  const live = view('available');
  assert.match(live, /Open release/i);
  assert.ok(live.includes('href="' + url + '"'));
});
