// How many independent approvals a change needs. A project sets a base number and can raise
// it for sensitive paths:
//
//   "review": { "quorum": 1, "tiers": [{ "paths": ["src/sandbox.mjs", "src/board/**"], "quorum": 2 }] }
//
// A change needs the largest quorum among the base and every tier it touches. Tiers can only
// raise the requirement, never lower it.
//
// The same block says how many submissions for one task may be rejected in review before the
// task stops being offered to workers: "review": { "maxRejections": 3 }.
//
// "review": { "ownerMayApprove": true } lets a maintainer's own review count for their own
// submissions, for projects with too few workers to review each other. It counts as one
// approval, so a tier that needs two still needs a second worker, unless ownerAgentReview
// (below) lets a recorded agent review stand in for it.
import { matchesAny } from './util.mjs';

const MAX_REJECTIONS = 3;

/** How many rejected submissions park a task. Anything but a positive number means the default. */
export function maxRejections(project) {
  const n = Number(project?.review?.maxRejections);
  return Number.isFinite(n) && n >= 1 ? n : MAX_REJECTIONS;
}

/** Whether a maintainer's review of their own submission counts. Off unless the project says so. */
export const ownerMayApprove = (project) => project?.review?.ownerMayApprove === true;

/**
 * "review": { "ownerAgentReview": true } lets an agent's review, recorded by the owner, stand in for
 * the second account on the owner's own sensitive changes. It needs ownerMayApprove, adds at most
 * one approval, and never counts for anyone else's change.
 */
export const ownerAgentReview = (project) => ownerMayApprove(project) && project?.review?.ownerAgentReview === true;

/**
 * "review": { "auto": { "paths": ["docs/guides/**"], "maxLines": 40 } } lets a small change merge with no
 * review when every file it touches is under those paths and none is in a tier. Nothing else is
 * relaxed: the merge pass still runs the checks itself in its sandbox, the path policy still
 * applies and a rejection still blocks. Off unless the project sets it.
 */
const AUTO_LINES = 40;
const AUTO_LINES_MAX = 200; // above this a change is no longer small, whatever the manifest says

/**
 * The size the auto rule goes by. Only ordinary text files can be small: a binary file has no
 * lines to count, and an empty, deleted, executable or otherwise special file is left to a
 * reviewer. A very long line counts as several, at 120 bytes of patch each.
 */
export function reviewableLines(diff) {
  // `opaque`: bytes that are not text, even where the repository's attributes make git call the file text.
  if (!diff?.lines || !Number.isFinite(diff.bytes) || diff.opaque !== false || diff.files.some((f) => f.binary || f.mode !== '100644' || !(f.added + f.removed))) return Infinity;
  return Math.max(diff.lines, Math.ceil(diff.bytes / 120));
}

/** `lines` is the size of the change; without it (a caller that has only globs) nothing is automatic. */
export function requiredQuorum(project, files = [], lines = Infinity) {
  const base = Number(project?.review?.quorum) || 1;
  let need = base;
  let auto = project?.review?.auto;
  const lower = (s) => String(s).toLowerCase();
  for (const tier of project?.review?.tiers || []) {
    if (!tier || !Array.isArray(tier.paths) || !tier.paths.every((p) => typeof p === 'string') || typeof tier.quorum !== 'number' || !Number.isFinite(tier.quorum)) {
      auto = null; // a tier that cannot be read may have been meant for these files
      continue;
    }
    // Letter case is ignored: docs/Security is docs/security on a checkout that does not tell them apart.
    if (!files.some((f) => matchesAny(lower(f), tier.paths.map(lower)))) continue;
    need = Math.max(need, tier.quorum);
    auto = null;
  }
  // A hidden file is configuration (.gitattributes, .nojekyll, .htaccess), never a low-risk text.
  if (files.some((f) => f.split('/').some((part) => part.startsWith('.')))) auto = null;
  const paths = Array.isArray(auto?.paths) ? auto.paths.filter((p) => typeof p === 'string' && p) : [];
  const limit = Math.min(Number.isInteger(auto?.maxLines) && auto.maxLines > 0 ? auto.maxLines : AUTO_LINES, AUTO_LINES_MAX);
  if (paths.length && files.length && files.every((f) => matchesAny(f, paths)) && lines >= 1 && lines <= limit) return 0;
  return need;
}
