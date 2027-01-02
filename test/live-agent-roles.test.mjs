import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { agentRole, agentRoles, loadProject } from '../src/project.mjs';
import { GitHubBoard, parseMarker } from '../src/board/github.mjs';
import { fingerprint } from '../src/identity.mjs';
import { progressReporter } from '../src/worker.mjs';
import { beginSession, sessionProgress } from '../src/session.mjs';
import { pageForReuse } from '../site/activity.mjs';
import { liveFeed, publicRole } from '../site/live.mjs';
import { projectList } from '../site/swarm-bridge.mjs';
import { mountProjects } from '../site/swarm-projects.mjs';

const roles = ['Product Manager', 'Software Engineer', 'QA Engineer', 'Code Reviewer', 'Architect',
  'Designer', 'Researcher', 'Marketer', 'Technical Writer'];
const repo = 'team/tools', ref = 'core/build', key = repo + '#core';
const claim = { task: ref, commentId: 42, issue: { number: 3 } };
const project = { id: 'core', repo, key, name: 'Tools', verify: [], milestones: [], merged: 0,
  tasks: [{ ref, title: 'Build', state: 'w', claim: { who: 'ada' }, verify: [] }] };
const view = live => projectList({ projects: [project], groups: new Map([[repo, { live, events: [] }]]) })[0];

test('only assigned roles are accepted and the contributor can override task metadata', t => {
  const dir = mkdtempSync(join(tmpdir(), 'swarm-role-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const base = join(dir, '.swarm/projects/core');
  mkdirSync(join(base, 'tasks'), { recursive: true });
  writeFileSync(join(base, 'project.json'), '{}');
  const load = role => {
    writeFileSync(join(base, 'tasks/build.md'), '---\nrole: ' + JSON.stringify(role) + '\n---\n');
    return loadProject(dir, 'core').tasks[0];
  };
  assert.deepEqual(agentRoles, roles);
  assert.equal(agentRole(), undefined);
  const task = load('Designer');
  assert.equal(agentRole(undefined, task.role), 'Designer');
  assert.equal(agentRole('Architect', task.role), 'Architect');
  for (const role of ['admin', 'constructor', 'QA Engineer\nprivate', '', 4, null, ['Architect']]) {
    assert.throws(() => load(role), RangeError);
    assert.throws(() => agentRole(role, task.role), RangeError);
    assert.equal(publicRole(role), undefined);
  }
});

test('the connector offers the same roles and refuses free text before claiming', async () => {
  const previous = process.env.SWARM_ACTIVITY_ROLES;
  let released, preview;
  try {
    delete process.env.SWARM_ACTIVITY_ROLES;
    released = await import('../src/mcp.mjs?released');
    process.env.SWARM_ACTIVITY_ROLES = '1';
    preview = await import('../src/mcp.mjs?roles');
  } finally {
    if (previous === undefined) delete process.env.SWARM_ACTIVITY_ROLES;
    else process.env.SWARM_ACTIVITY_ROLES = previous;
  }
  const { donateArgs, TOOLS } = preview;
  assert.throws(() => released.donateArgs({ role: 'Designer' }), /not enabled/);
  for (const name of ['swarm_begin', 'swarm_donate']) {
    assert.equal(released.TOOLS.find(entry => entry.name === name).inputSchema.properties.role, undefined);
    const tool = TOOLS.find(entry => entry.name === name);
    assert.deepEqual(tool.inputSchema.properties.role.enum, roles);
    assert.ok(!tool.inputSchema.required?.includes('role'));
  }
  assert.deepEqual(donateArgs({ role: 'QA Engineer' }), ['run', '--role', 'QA Engineer']);
  assert.throws(() => donateArgs({ role: 'admin' }), RangeError);
  await assert.rejects(beginSession({ role: 'admin' }), RangeError);
});

test('the signed progress path preserves all nine roles without changing the signer, claim or author', async () => {
  const pair = generateKeyPairSync('ed25519');
  const publicKey = pair.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  const identity = { id: fingerprint(publicKey), handle: 'worker', publicKey,
    privateKey: pair.privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64') };
  const board = new GitHubBoard({ repo, mirror: { projects: [], branch: 'main', dir: '/nonexistent' }, identity });
  let body;
  board.api = async (_, __, request) => { body = request.body; return { id: 43 }; };
  const at = new Date().toISOString();
  const claims = [{ id: 42, key: identity.id, who: 'ada', ref, t: at }];
  for (const role of [...roles, undefined]) {
    let update;
    const report = progressReporter({ progress: (_, fields) => { update = fields; } }, claim, { runner: 'codex', role });
    for (const phase of ['writing', 'checking']) {
      report(phase);
      await board.progress(claim, update);
      const doc = parseMarker(body, ref);
      assert.deepEqual([doc.signer.id, doc.claimId, doc.role, doc.phase], [identity.id, 42, role, phase]);
      assert.equal('role' in doc, role !== undefined);
      const comment = { body, id: 43, user: { login: 'ada' }, created_at: at, updated_at: at,
        issue_url: 'https://api.github.com/repos/team/tools/issues/3' };
      const rows = pageForReuse('comments', [comment], repo);
      const [a] = liveFeed(rows, { claims });
      assert.deepEqual([a.role, a.who, a.agent], [role, 'ada', 'Codex']);
      assert.equal(view([a]).live[0].role, role);
      assert.deepEqual(liveFeed(rows, { claims: [{ ...claims[0], who: 'another' }] }), []);
    }
  }
  assert.throws(() => board.progress(claim, { role: 'admin' }), RangeError);
});

test('a resumed session retains its original public label', () => {
  const updates = [];
  const session = { claim, id: 'local-only', role: 'Researcher', agent: { runner: 'shell:codex' } };
  const board = { progress: (_, row) => updates.push(row) };
  sessionProgress(session, board, project, { ...project.tasks[0], role: 'Designer' })('checking');
  assert.equal(updates[0].role, 'Researcher');
  assert.equal(JSON.stringify(updates).includes(session.id), false);
});

test('public rows link the contributor separately from evidence and disambiguate repeated roles', t => {
  const noop = () => {};
  const location = new URL('https://example.org/?view=activity');
  for (const [name, value] of Object.entries({
    location, setInterval: noop, window: { addEventListener: noop },
    document: { fonts: { addEventListener: noop }, addEventListener: noop },
    ResizeObserver: class { observe() {} }
  })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => previous ? Object.defineProperty(globalThis, name, previous) : delete globalThis[name]);
  }
  const root = { addEventListener: noop, querySelector: () => null, querySelectorAll: () => [],
    getBoundingClientRect: () => ({ x: 0, y: 0 }) };
  const row = { ref, who: 'ada', key: 'local-key', role: 'Code Reviewer', phase: 'writing', agent: 'Codex',
    at: new Date().toISOString(), url: 'https://github.com/team/tools/issues/3#issuecomment-43' };
  const p = view([{ ...row, claimId: 9 }, { ...row, claimId: 10 }]);
  assert.deepEqual([p.count, p.sessionCount], [1, 2]);
  const render = (search, data) => {
    location.search = search;
    mountProjects(root, { select: noop, storageKey: 'test', desktop: true }).update([data], { active: data.sessionCount });
    return root.innerHTML;
  };
  const html = render('?view=activity', p);
  assert.match(html, /href="https:\/\/github.com\/ada">@ada<\/a> · Code Reviewer · Codex/);
  assert.ok(html.includes('href="' + row.url + '"'));
  for (const claimId of [9, 10]) assert.ok(html.includes(ref + ' #' + claimId));
  assert.match(render('?view=explore', p), /@ada<\/a>’s Code Reviewer.*<br><small>Codex/);
  const legacy = render('?view=activity', view([{ ...row, role: '<admin>', agent: 'unknown' }]));
  assert.match(legacy, /@ada<\/a> · Agent/);
  assert.doesNotMatch(legacy, /admin/);
});
