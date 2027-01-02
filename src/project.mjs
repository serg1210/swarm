// Projects and tasks live in the repository itself, under .swarm/projects/<id>/.
// Only what maintainers have merged to the default branch is ever executed.
import fs from 'node:fs';
import path from 'node:path';
import { readJson, parseFrontmatter } from './util.mjs';
import { isoDate } from './promise.mjs';
import { verifyDoc } from './identity.mjs';

export const SWARM_DIR = '.swarm';

// Display labels only. They do not participate in task selection, claims or review.
export const agentRoles = Object.freeze([
  'Product Manager', 'Software Engineer', 'QA Engineer', 'Code Reviewer', 'Architect',
  'Designer', 'Researcher', 'Marketer', 'Technical Writer',
]);

export function agentRole(explicit, fallback) {
  const role = explicit === undefined ? fallback : explicit;
  if (role !== undefined && !agentRoles.includes(role)) {
    throw new RangeError('Choose a public agent role from ' + agentRoles.join(', '));
  }
  return role;
}

const DEFAULTS = {
  paths: ['**'],
  protect: [],
  verify: [],
  limits: { maxFilesChanged: 40, maxDiffLines: 2000 },
  review: { quorum: 1 },
  replication: 1,
  claimTtlMinutes: 90,
};

// Never writable by a contribution, whatever a project manifest says.
export const ALWAYS_PROTECTED = [
  '.swarm/projects/*/project.json',
  '.swarm/projects/*/tasks/**',
  '.swarm/projects/*/precedents.md', // a change must not edit what its reviewer is told to consult
  '.github/**',
  '.swarm/receipts/**',
  '.swarm/reviews/**',
  '.git/**',
  '.gitmodules',
];

export function loadProjects(root) {
  const base = path.join(root, SWARM_DIR, 'projects');
  if (!fs.existsSync(base)) return [];
  return fs
    .readdirSync(base, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(base, d.name, 'project.json')))
    .map((d) => loadProject(root, d.name))
    .sort((a, b) => a.id.localeCompare(b.id));
}

export function loadProject(root, id) {
  const dir = path.join(root, SWARM_DIR, 'projects', id);
  const manifest = readJson(path.join(dir, 'project.json'));
  const project = {
    ...DEFAULTS,
    ...manifest,
    id,
    vision: manifest.vision ?? null,
    limits: { ...DEFAULTS.limits, ...manifest.limits },
    review: { ...DEFAULTS.review, ...manifest.review },
  };
  for (const v of project.verify) {
    if (!v.name || !v.run) throw new Error(`Project ${id}: every verify step needs "name" and "run"`);
  }
  project.tasks = loadTasks(root, project);
  project.precedents = loadPrecedents(path.join(dir, 'precedents.md'));
  // Opt-in: only maintainers' accepted, signed receipts in this checkout activate
  // retained checks. Commands are always read from trusted task definitions.
  if (manifest.retainAcceptedChecks !== undefined && typeof manifest.retainAcceptedChecks !== 'boolean') {
    throw new Error(`Project ${id}: retainAcceptedChecks must be boolean`);
  }
  project.retainedTaskIds = manifest.retainAcceptedChecks === true ? acceptedTaskIds(root, project) : [];
  project.completedTaskIds = manifest.retainAcceptedChecks === true ? [...completedTasks(root, id, project.tasks)] : [];
  return project;
}

// Precedents: what the project's reviewers objected to before, one `### id` entry per decision in
// precedents.md next to the manifest. The review prompt carries the text itself, because a
// reviewing agent told only where the file is often cannot or does not open it (eval/review).
export const MAX_PRECEDENT_CHARS = 12_000;

/** `{ text, more }`: whole entries in file order up to the limit, and how many were left out. Null without entries. */
export function loadPrecedents(file) {
  if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return null;
  const entries = fs.readFileSync(file, 'utf8').split(/^(?=### )/m).filter((e) => e.startsWith('### '));
  let shown = 0;
  let size = 0;
  while (shown < entries.length && size + entries[shown].length <= MAX_PRECEDENT_CHARS) size += entries[shown++].length;
  return shown ? { text: entries.slice(0, shown).join('').trim(), more: entries.length - shown } : null;
}

// Project rules: "rules": [{ "rule": "...", "owner": "@login", "until": "2027-03-01" }]. A rulebook
// only grows, so each rule needs a named owner and a sunset date, and a project keeps at most
// MAX_RULES: adding one means retiring or renewing another. Expired rules drop out by themselves.
export const MAX_RULES = 10;
export const MAX_RULE_DAYS = 180;

/** The rules still in force today, as the prompts show them. Lint reports the ones left out. */
export function activeRules(project, now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  return (Array.isArray(project?.rules) ? project.rules : [])
    .filter((r) => typeof r?.rule === 'string' && r.rule.trim() && typeof r.owner === 'string' && r.owner.trim() && isoDate(r.until) && r.until.length === 10 && r.until >= today)
    .slice(0, MAX_RULES)
    .map((r) => r.rule.trim().replace(/\s+/g, ' ').slice(0, 200));
}

/** A task can advertise a response target. It grants no review or approval rights. */
export function reviewTarget(meta, report) {
  const hasLogin = Object.hasOwn(meta, 'reviewer');
  const hasHours = Object.hasOwn(meta, 'reviewHours');
  if (!hasLogin && !hasHours) return null;
  const { reviewer, reviewHours } = meta;
  const loginOK = hasLogin && typeof reviewer === 'string' && reviewer.length <= 39 &&
    /^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/.test(reviewer);
  const hoursOK = hasHours && (reviewHours === 24 || reviewHours === 48);
  if (!loginOK) report?.('reviewer must be a GitHub login without @ (1–39 letters, digits or single interior hyphens)');
  if (!hoursOK) report?.('reviewHours must be the number 24 or 48');
  return loginOK && hoursOK ? { reviewer, reviewHours } : null;
}

function loadTasks(root, project) {
  const dir = path.join(root, SWARM_DIR, 'projects', project.id, 'tasks');
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .sort()
    .map((f) => {
      const { meta, body } = parseFrontmatter(fs.readFileSync(path.join(dir, f), 'utf8'));
      const id = meta.id || path.basename(f, '.md');
      if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) throw new Error(`Task id "${id}" must be lowercase letters, digits and dashes`);
      return {
        id,
        ref: `${project.id}/${id}`,
        project: project.id,
        title: meta.title || id,
        ...(meta.role !== undefined && { role: agentRole(meta.role) }),
        status: meta.status || 'ready',
        scope: meta.scope === 'cut' ? 'cut' : 'must',
        ...(meta.deliveredBy === 'maintainer' && { deliveredBy: 'maintainer' }),
        size: meta.size || 'M',
        paths: meta.paths || project.paths,
        ...(typeof meta.sourceIssue === 'string' && { sourceIssue: meta.sourceIssue }),
        verify: (meta.verify || []).map((v, i) => (typeof v === 'string' ? { name: `task-${i + 1}`, run: v } : v)),
        outcome: typeof meta.outcome === 'string' && meta.outcome.trim() ? meta.outcome.trim() : null,
        feature: typeof meta.feature === 'string' && meta.feature.trim() ? meta.feature.trim() : null,
        ...reviewTarget(meta),
        // Tasks that must be merged first: until then this one is not offered (openTasks in worker.mjs).
        after: (Array.isArray(meta.after) ? meta.after : meta.after === undefined ? [] : [meta.after]).map(String),
        // New dependencies the task allows: true for any, else a list of package names (none by default).
        dependencies: meta.dependencies === true ? true : Array.isArray(meta.dependencies) ? meta.dependencies.filter((d) => typeof d === 'string') : [],
        body,
        file: path.join(SWARM_DIR, 'projects', project.id, 'tasks', f),
      };
    });
}

/** True while a task named in `after` has not merged: `done` is the set of the project's finished task ids. */
export const waitsOn = (task, done) => (task.after || []).some((id) => !done?.has(id));

/** Maintainer work closes the queue without manufacturing a signed receipt or volunteer credit. */
export function completedTasks(root, projectId, tasks) {
  const dir = path.join(root, SWARM_DIR, 'receipts', projectId);
  const done = new Set();
  if (fs.existsSync(dir)) {
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      if (d.isDirectory() && fs.readdirSync(path.join(dir, d.name)).some(f => f.endsWith('.json') && receiptInPlace(root, path.posix.join(SWARM_DIR, 'receipts', projectId, d.name, f)))) done.add(d.name);
    }
  }
  const projectDir = path.join(root, SWARM_DIR, 'projects', projectId);
  if (!tasks && fs.existsSync(path.join(projectDir, 'project.json'))) tasks = loadProject(root, projectId).tasks;
  for (const task of tasks || []) {
    if (task.deliveredBy === 'maintainer' && task.status === 'blocked' &&
        fs.existsSync(path.join(projectDir, 'tasks', task.id + '.test.mjs'))) done.add(task.id);
  }
  return done;
}

export function findTask(projects, ref) {
  const [projectId, taskId] = ref.includes('/') ? ref.split('/') : [null, ref];
  for (const p of projects) {
    if (projectId && p.id !== projectId) continue;
    const t = p.tasks.find((x) => x.id === taskId);
    if (t) return { project: p, task: t };
  }
  return null;
}

// Receipts are authority-accepted only when loaded from the trusted branch
// or pinned base, never the proposed contribution's checkout.
function acceptedTaskIds(root, project) {
  const dir = path.join(root, SWARM_DIR, 'receipts', project.id);
  if (!fs.existsSync(dir)) return [];
  const accepted = [];
  for (const item of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!item.isDirectory()) throw new Error(`Project ${project.id}: unexpected receipt entry ${item.name}`);
    const files = fs.readdirSync(path.join(dir, item.name), { withFileTypes: true }).filter(f => f.name.endsWith('.json'));
    if (!files.length) continue;
    if (!project.tasks.some(t => t.id === item.name)) throw new Error(`Project ${project.id}: accepted task ${item.name} is missing its definition`);
    for (const file of files) {
      const r = file.isFile() ? readJson(path.join(dir, item.name, file.name)) : null;
      if (!r || r.kind !== 'receipt' || r.v !== 1 || r.project !== project.id || r.task !== item.name ||
          file.name !== r.signer?.id + '.json' || !verifyDoc(r).ok ||
          ![r.base, r.work, r.tree].every(s => typeof s === 'string' && /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(s)) ||
          !Array.isArray(r.verify) || r.verify.some(v => v?.exit !== 0 || typeof v.name !== 'string' || typeof v.run !== 'string')) {
        throw new Error(`Project ${project.id}: invalid accepted receipt for ${item.name}`);
      }
    }
    accepted.push(item.name);
  }
  return accepted;
}

/** Project checks, current task checks, and opted-in accepted task checks.
 * Retained commands originate only from the task files, never receipt text.
 * Exact duplicate commands/timeouts are covered once; different timeouts
 * or commands sharing a display name remain distinct.
 */
export function verifySteps(project, task) {
  const direct = [...project.verify, ...task.verify];
  if (project.retainAcceptedChecks !== true) return direct;
  const key = v => JSON.stringify([v.run, v.timeoutSec || 300]);
  const seen = new Set(direct.map(key));
  const retained = [];
  for (const previous of project.tasks.filter(t => project.retainedTaskIds.includes(t.id))) {
    for (const v of previous.verify) {
      if (seen.has(key(v))) continue;
      seen.add(key(v));
      retained.push({ ...v, name: `retained:${previous.id}/${v.name}` });
    }
  }
  return [...direct, ...retained];
}

/**
 * Why a task exists, from the manifest and task file: project name, description, vision, the
 * milestone the task belongs to and the task's outcome. Lines for an agent prompt; empty when
 * the project says none of it.
 */
export function projectContext(project, task) {
  const lines = [];
  if (project?.name || project?.description) lines.push(`- Project: ${[project.name, project.description].filter(Boolean).join(': ')}`);
  if (project?.vision) lines.push(`- Vision: ${project.vision}`);
  const m = (Array.isArray(project?.milestones) ? project.milestones : []).find((x) => Array.isArray(x?.tasks) && x.tasks.includes(task?.id));
  if (m) lines.push(`- This task is part of milestone ${m.title || m.id}${m.benefit ? `: ${m.benefit}` : ''}`);
  if (task?.outcome) lines.push(`- Outcome this task should deliver: ${task.outcome}`);
  return lines.length ? ['# Project context', ...lines, ''] : [];
}

export function protectedGlobs(project) {
  return [...ALWAYS_PROTECTED, ...project.protect];
}

// Joined as written, never normalized: an empty or ".." project or task must not name another receipt's path.
export function receiptPath(projectId, taskId, workerId) {
  return [SWARM_DIR, 'receipts', projectId, taskId, `${workerId}.json`].join('/');
}

/** Receipts are filed by project and task, so each is one folder name: a string with no slash. */
export const filedBy = (receipt) => [receipt?.project, receipt?.task].every((id) => typeof id === 'string' && !id.includes('/'));

/**
 * The receipt at `file` (a path from the repository root), or null unless it is signed and stored
 * where its own project, task and signer say. A copy under another name, a receipt edited after
 * signing and a file that does not parse earn no credit and finish no task.
 * shortcut: renaming a project or task folder orphans its receipts, add an alias list when a project needs to rename.
 */
export function receiptInPlace(root, file) {
  try {
    const receipt = JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
    return receipt?.kind === 'receipt' && filedBy(receipt) && verifyDoc(receipt).ok &&
      file === receiptPath(receipt.project, receipt.task, receipt.signer.id) ? receipt : null;
  } catch {
    return null; // unreadable, not JSON, or a key that is not text
  }
}
