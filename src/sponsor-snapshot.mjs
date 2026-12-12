// The volunteer supplies the entire edit scope. A signed discovery preview proves only
// what this volunteer observed, so every authorization also rechecks the target.
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { verifyDoc } from './identity.mjs';
import { consent, isPolicyPath, validateRepo } from './sponsor.mjs';
import { previewSponsor } from './sponsor-preview.mjs';
import { canonicalJson, sha256 } from './util.mjs';

const fields = ['repo', 'repositoryId', 'base', 'issue', 'description', 'paths', 'image'];
const positive = (n) => Number.isSafeInteger(n) && n > 0;
const oid = (s) => typeof s === 'string' && /^[0-9a-f]{40}$/.test(s);
const restricted = [
  /^(?:codeowners|owners|maintainers|authors|security|governance|contributing|agents|polic(?:y|ies)|license[sd]?|licence[sd]?|unlicense|copying|copyright|notice|patents|dco|cla)(?:[._-]|$)/i,
  /^(?:node_modules|vendor|package\.json|npm-shrinkwrap\.json|pnpm-workspace\.ya?ml|deno\.jsonc?|jsr\.json|bunfig\.toml)$/i,
  /^(?:pyproject\.toml|setup\.(?:cfg|py)|pytest\.ini|tox\.ini|pipfile|(?:requirements|constraints|environment)(?:[._-].*)?)$/i,
  /^(?:cargo\.toml|rust-toolchain(?:\.toml)?|go\.(?:mod|sum|work|work\.sum)|gemfile|composer\.json|pom\.xml|.*\.gradle(?:\.kts)?|.*\.[cf]sproj)$/i,
  /^(?:package\.(?:swift|resolved)|pubspec\.ya?ml|.*\.gemspec|mix\.exs|deps\.edn|cmakelists\.txt|(?:build|module|workspace)\.bazel)$/i,
  /(?:^|[._-])lock(?:b|file)?(?:[._-]|$)|^(?:dockerfile|makefile|jenkinsfile|manifest|dependabot)(?:[._-]|$)/i,
];

function safeComponent(name) {
  return /^[a-z0-9_][a-z0-9._-]{0,254}$/i.test(name) && !name.includes('..') && !name.endsWith('.')
    && !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)
    && !isPolicyPath(name) && !restricted.some((rule) => rule.test(name));
}

function dataField(object, key) {
  const field = Object.getOwnPropertyDescriptor(object, key);
  return field?.enumerable && Object.hasOwn(field, 'value');
}

export function validatePlan(plan) {
  if (!plan || ![Object.prototype, null].includes(Object.getPrototypeOf(plan)) ||
      Reflect.ownKeys(plan).length !== fields.length || !fields.every((k) => dataField(plan, k))) {
    throw new Error('Expected exactly the seven sponsor plan fields.');
  }
  validateRepo(plan.repo);
  if (!positive(plan.repositoryId) || !positive(plan.issue)) throw new Error('Expected a positive repositoryId and issue number.');
  if (typeof plan.base !== 'string' || !oid(plan.base.toLowerCase())) throw new Error('Expected a full base commit SHA.');
  if (typeof plan.description !== 'string' || !plan.description.trim() || plan.description.length > 2000 ||
      /[\p{Cc}\p{Bidi_Control}]/u.test(plan.description.replace(/[\r\n\t]/g, ''))) {
    throw new Error('Provide a volunteer description of 1 to 2,000 characters.');
  }
  if (typeof plan.image !== 'string' || !/^sha256:[0-9a-f]{64}$/.test(plan.image)) throw new Error('Expected a local Docker image ID.');
  if (!Array.isArray(plan.paths) || !plan.paths.length || plan.paths.length > 10 ||
      Reflect.ownKeys(plan.paths).length !== plan.paths.length + 1) throw new Error('Approve 1 to 10 literal file paths.');
  const seen = [];
  for (let i = 0; i < plan.paths.length; i++) {
    if (!dataField(plan.paths, i)) throw new Error('Expected literal file paths.');
    const file = plan.paths[i];
    if (typeof file !== 'string' || file.length > 4096 || !file.split('/').every(safeComponent)) {
      throw new Error('Unsafe or protected sponsor path. Approve only literal source files.');
    }
    const key = file.toLowerCase();
    if (seen.some((prior) => prior === key || prior.startsWith(key + '/') || key.startsWith(prior + '/'))) {
      throw new Error('Duplicate or overlapping sponsor paths.');
    }
    seen.push(key);
  }
  return plan;
}

function readSnapshot(home, repositoryId) {
  if (typeof home !== 'string' || !home) throw new Error('Missing sponsor home.');
  let dir = home;
  for (const part of ['', 'sponsored', String(repositoryId)]) {
    dir = path.join(dir, part);
    if (!fs.lstatSync(dir).isDirectory()) throw new Error('Expected a real sponsor directory, without symlinks.');
  }
  const file = path.join(dir, 'project.json');
  if (!fs.lstatSync(file).isFile()) throw new Error('Expected a regular sponsor snapshot file, without symlinks.');
  const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = fs.constants;
  const fd = fs.openSync(file, O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
  try {
    const st = fs.fstatSync(fd);
    if (!st.isFile() || st.size > 1024 * 1024) throw new Error('Invalid sponsor snapshot file.');
    return JSON.parse(fs.readFileSync(fd, 'utf8'));
  } finally {
    fs.closeSync(fd);
  }
}

// This is an execution boundary. Even two matching previews cannot introduce new commands.
const allowed = [
  { name: 'npm', run: 'npm test' }, { name: 'pytest', run: 'python -m pytest' },
  { name: 'cargo', run: 'cargo test' }, { name: 'go', run: 'go test ./...' },
];

function approval(snapshot, plan) {
  const { repo, repositoryId, base, branch, tree, permission, topics, policy, project, issueAuthors } = snapshot;
  if (snapshot.localOnly !== true || !isDeepStrictEqual(snapshot.approvedPaths, []) ||
      repositoryId !== plan.repositoryId || repo?.toLowerCase() !== plan.repo.toLowerCase() ||
      base !== plan.base.toLowerCase() || !oid(tree) || typeof branch !== 'string' || !branch ||
      ![null, 'READ', 'TRIAGE', 'WRITE', 'MAINTAIN', 'ADMIN'].includes(permission) ||
      project?.repo !== repo || project.sponsored !== true) {
    throw new Error('Sponsor snapshot does not match the local plan or target.');
  }

  const decision = consent({}, { topics });
  if (!Array.isArray(topics) || !decision.ok || policy?.reason !== decision.reason || !Array.isArray(policy.evidence) ||
      !policy.evidence.every((p) => isPolicyPath(p?.path) && p.path !== '.swarm-optout' && oid(p.sha))) {
    throw new Error('Invalid or incomplete sponsor policy evidence.');
  }
  const checks = project.verify;
  if (!Array.isArray(checks) || !checks.length ||
      !isDeepStrictEqual(checks, allowed.filter((a) => checks.some((c) => c?.name === a.name)))) {
    throw new Error('Expected the supported sponsor checks in discovery order.');
  }
  const matches = project.tasks?.filter((task) => task?.issue === plan.issue);
  const task = matches?.[0];
  if (matches?.length !== 1 || Object.keys(task).length !== 6 || task.id !== 'issue-' + plan.issue ||
      task.status !== 'ready' || task.size !== 'M' ||
      typeof task.title !== 'string' || !task.title.trim() || task.title.length > 120 ||
      task.url?.toLowerCase() !== 'https://github.com/' + repo.toLowerCase() + '/issues/' + plan.issue) {
    throw new Error('The selected sponsor issue is no longer eligible.');
  }
  const author = issueAuthors?.[plan.issue];
  if (!issueAuthors || !Object.hasOwn(issueAuthors, plan.issue) ||
      (author !== null && (typeof author !== 'string' || !/^[a-z0-9_-]+(?:\[bot\])?$/i.test(author)))) {
    throw new Error('Missing or invalid sponsor issue author.');
  }
  return { repo, repositoryId, base, branch, tree, permission, topics, policy, projectId: project.id, checks, task, author };
}

export async function authorizeSponsor(plan, { home, identity, discover = previewSponsor, expectedDigest } = {}) {
  validatePlan(plan);
  const original = canonicalJson(plan);
  const snapshot = readSnapshot(home, plan.repositoryId);
  if (typeof identity?.publicKey !== 'string' || snapshot?.signer?.publicKey !== identity.publicKey || !verifyDoc(snapshot).ok ||
      Buffer.from(snapshot.sig, 'base64').toString('base64') !== snapshot.sig) {
    throw new Error('Sponsor snapshot requires a valid signature from this volunteer.');
  }
  const digest = sha256(canonicalJson(snapshot));
  if (expectedDigest !== undefined && digest !== expectedDigest) throw new Error('Sponsor snapshot digest changed.');
  const saved = approval(snapshot, plan);
  const fresh = await discover(plan.repo, { dryRun: true });
  if (original !== canonicalJson(validatePlan(plan)) || !isDeepStrictEqual(saved, approval(fresh, plan))) {
    throw new Error('The sponsor plan, target, policy, checks, issue or author changed. Review a fresh preview.');
  }
  // A volunteer can replace a saved preview while GitHub is responding.
  if (sha256(canonicalJson(readSnapshot(home, plan.repositoryId))) !== digest) throw new Error('Sponsor snapshot changed during discovery.');
  return { digest, tree: saved.tree, checks: saved.checks, author: saved.author };
}
