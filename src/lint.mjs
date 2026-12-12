// Static checks for .swarm/projects/*: manifests and task files.
import fs from 'node:fs';
import path from 'node:path';
import { parseFrontmatter, matchesAny } from './util.mjs';
import { ALWAYS_PROTECTED, reviewTarget, starterWindow } from './project.mjs';

const KNOWN_KEYS = new Set(['name', 'description', 'paths', 'protect', 'verify', 'limits', 'review', 'replication', 'claimTtlMinutes', 'sandbox', 'vision', 'milestones']);
const STATUSES = new Set(['ready', 'blocked', 'draft']);
const ID_RE = /^[a-z0-9][a-z0-9-]*$/;

/** Returns [{ file, problem }] for everything wrong under <root>/.swarm/projects. Never throws. */
export function lintRepo(root) {
  const problems = [];
  const projectsDir = path.join(root, '.swarm', 'projects');
  let ids = [];
  try {
    ids = fs.readdirSync(projectsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  } catch {
    return problems;
  }
  for (const id of ids) {
    try {
      lintProject(root, id, problems);
    } catch (e) {
      problems.push({ file: `.swarm/projects/${id}`, problem: `could not be checked: ${e.message}` });
    }
  }
  return problems;
}

function lintProject(root, id, problems) {
  const rel = `.swarm/projects/${id}`;
  const manifestFile = `${rel}/project.json`;
  const manifestPath = path.join(root, manifestFile);
  let manifest;
  if (!fs.existsSync(manifestPath)) {
    problems.push({ file: manifestFile, problem: 'missing project.json' });
  } else {
    try {
      manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    } catch (e) {
      problems.push({ file: manifestFile, problem: `not valid JSON (${e.message})` });
    }
    if (manifest !== undefined) lintManifest(manifest, manifestFile, problems);
  }
  const tasksDir = path.join(root, rel, 'tasks');
  const taskFiles = fs.existsSync(tasksDir) ? fs.readdirSync(tasksDir).filter((n) => n.endsWith('.md')).sort() : [];
  const protect = [...ALWAYS_PROTECTED, ...(Array.isArray(manifest?.protect) ? manifest.protect.filter((g) => typeof g === 'string') : [])];
  for (const f of taskFiles) lintTask(root, `${rel}/tasks/${f}`, path.join(tasksDir, f), problems, protect);
  if (manifest && typeof manifest === 'object' && !Array.isArray(manifest)) {
    const ids = new Set(taskFiles.map((f) => {
      const { meta } = parseFrontmatter(fs.readFileSync(path.join(tasksDir, f), 'utf8'));
      return meta.id || path.basename(f, '.md');
    }));
    lintMilestones(manifest.milestones, ids, manifestFile, problems);
  }
}

/** A milestone is a fixed set of existing tasks with one line on what it gives users. */
function lintMilestones(milestones, taskIds, file, problems) {
  if (milestones === undefined) return;
  if (!Array.isArray(milestones)) return problems.push({ file, problem: 'milestones must be a list' });
  const seen = new Set();
  const owner = new Map();
  milestones.forEach((m, i) => {
    const at = `milestones[${i}]`;
    if (!m || typeof m !== 'object' || Array.isArray(m)) return problems.push({ file, problem: `${at} must be an object` });
    const name = typeof m.id === 'string' && m.id.trim() ? m.id : null;
    if (!name) problems.push({ file, problem: `${at} needs an "id"` });
    else if (seen.has(name)) problems.push({ file, problem: `milestone "${name}" is listed twice` });
    else seen.add(name);
    const label = name ? `milestone "${name}"` : at;
    if (m.title !== undefined && typeof m.title !== 'string') problems.push({ file, problem: `${label}: title must be a string` });
    if (typeof m.benefit !== 'string' || !m.benefit.trim()) problems.push({ file, problem: `${label} needs a "benefit": one line on what reaching it gives users` });
    else if (m.benefit.trim().length > 120) problems.push({ file, problem: `${label}: benefit is longer than 120 characters` });
    if (m.target !== undefined && (typeof m.target !== 'string' || Number.isNaN(Date.parse(m.target)))) problems.push({ file, problem: `${label}: target must be a date such as 2026-12-31` });
    if (!Array.isArray(m.tasks) || !m.tasks.length) return problems.push({ file, problem: `${label} needs "tasks": the task ids it is made of` });
    for (const id of m.tasks) {
      if (!taskIds.has(id)) problems.push({ file, problem: `${label} lists task "${id}", which does not exist` });
      else if (owner.has(id)) problems.push({ file, problem: `task "${id}" is in both milestone "${owner.get(id)}" and ${label}` });
      else owner.set(id, name || at);
    }
  });
}

function lintManifest(manifest, file, problems) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    problems.push({ file, problem: 'must be a JSON object' });
    return;
  }
  for (const key of Object.keys(manifest)) {
    if (!KNOWN_KEYS.has(key)) problems.push({ file, problem: `unknown key "${key}"` });
  }
  if (manifest.vision !== undefined && typeof manifest.vision !== 'string') problems.push({ file, problem: 'vision must be a string' });
  if (!Array.isArray(manifest.verify) || manifest.verify.length === 0) {
    problems.push({ file, problem: 'no verify steps' });
    return;
  }
  manifest.verify.forEach((v, i) => {
    if (!v || typeof v !== 'object') return problems.push({ file, problem: `verify[${i}] must be an object with name and run` });
    if (!v.name) problems.push({ file, problem: `verify[${i}] is missing "name"` });
    if (!v.run) problems.push({ file, problem: `verify[${i}] is missing "run"` });
  });
}

function lintTask(root, file, abs, problems, protect = []) {
  const { meta, body } = parseFrontmatter(fs.readFileSync(abs, 'utf8'));
  // A task that must change a protected file can never be submitted: every attempt is refused.
  for (const p of Array.isArray(meta.paths) ? meta.paths : []) {
    // A glob is checked through two sample paths, one level and two deep: both protected means the task is blocked.
    const probe = (deep) => String(p).replace(/\*\*/g, deep).replace(/\*/g, 'swarm-probe');
    if (matchesAny(probe('swarm-probe'), protect) && matchesAny(probe('swarm-probe/swarm-probe'), protect)) problems.push({ file, problem: `paths lists "${p}", which the project protects, so no submission could ever change it` });
  }
  // A ready task with explicit but unusable paths can be claimed, yet every edit is refused. A missing key inherits the project paths.
  // Imported tasks get a stricter paths check below.
  if (meta.paths !== undefined && meta.sourceIssue === undefined && (meta.status ?? 'ready') === 'ready') {
    if (!Array.isArray(meta.paths)) problems.push({ file, problem: 'paths must be a list of file paths or globs' });
    else if (!meta.paths.length) problems.push({ file, problem: 'paths is empty, so a worker could not edit any file; list paths or remove the key to use the project paths' });
    else if (!meta.paths.every((p) => typeof p === 'string' && p.trim())) problems.push({ file, problem: 'paths has a blank or non-string entry' });
  }
  if (!meta.title) problems.push({ file, problem: 'missing title' });
  reviewTarget(meta, problem => problems.push({ file, problem }));
  starterWindow(meta, problem => problems.push({ file, problem }));
  const id = meta.id || path.basename(file, '.md');
  if (typeof id !== 'string' || !ID_RE.test(id)) problems.push({ file, problem: `id "${id}" must be lowercase letters, digits and dashes` });
  if (meta.status !== undefined && !STATUSES.has(meta.status)) problems.push({ file, problem: `status "${meta.status}" must be ready, blocked or draft` });
  if (typeof meta.outcome === 'string' && meta.outcome.trim().length > 120) problems.push({ file, problem: 'outcome is longer than 120 characters' });
  if (typeof meta.feature === 'string' && meta.feature.trim().length > 60) problems.push({ file, problem: 'feature is longer than 60 characters' });
  if (!body.trim()) problems.push({ file, problem: 'empty body' });
  const verify = Array.isArray(meta.verify) ? meta.verify : [];
  if (meta.sourceIssue !== undefined && (meta.status ?? 'ready') === 'ready') {
    const text = s => typeof s === 'string' && s.trim();
    if (!Array.isArray(meta.paths) || !meta.paths.length || !meta.paths.every(text)) problems.push({ file, problem: 'an imported task needs explicit editable paths' });
    if (!text(meta.outcome)) problems.push({ file, problem: 'an imported task needs an outcome' });
    if (!verify.length || !verify.every(v => text(typeof v === 'string' ? v : v?.run))) problems.push({ file, problem: 'an imported task needs a verify step' });
    if (!/^## Acceptance\s*\n\s*\S/m.test(body) || body.includes('Replace this line with concrete acceptance criteria.') || body.includes('Describe the user-visible outcome in your own words.')) {
      problems.push({ file, problem: 'replace the imported draft with a goal and acceptance criteria' });
    }
  }
  for (const v of verify) {
    const cmd = typeof v === 'string' ? v : v && v.run;
    if (typeof cmd !== 'string') continue;
    for (const m of cmd.matchAll(/\.swarm\/projects\/[^\s"'`;|&]+/g)) {
      if (!fs.existsSync(path.join(root, m[0]))) problems.push({ file, problem: `verify references missing file ${m[0]}` });
    }
  }
}
