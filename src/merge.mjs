// The merge rule, kept in one place so a change to it is easy to see in review.
//
// A submission is merged when all of these hold:
//   - its shape, signature and path policy check out against the rules of its base commit;
//   - the project's verify steps pass on the machine doing the merge;
//   - it has the required number of signed approvals, for this exact commit, from workers
//     other than the one who submitted it. The number is the project's quorum, or more when
//     the change touches paths the project put in a higher tier (see quorum.mjs);
//   - no such worker's latest review is a rejection.
// A project can name low-risk paths where a small change needs no approval ("review": { "auto" },
// see quorum.mjs). The other conditions hold for it unchanged.
// An agent can run this on a schedule (`swarm maintain`); it cannot approve its own worker's work,
// unless the project sets "review": { "ownerMayApprove": true } and the worker merging is the
// one who submitted it. Merging needs push access, so in practice that is a maintainer.
//
// After the merge, when the submission was built on an older base than the branch it lands on,
// its checks run again on the merged branch: two changes can each pass alone and break together.
// A failure comes back as `regression`, and `swarm maintain` stops that pass.
//
// A rejected submission can never be merged, and while it stays open it holds its task. The
// maintainer's pass therefore withdraws it (withdrawIfRejected), which opens the task again.
import { step, ok, warn, fail, log, c, removeTree } from './util.mjs';
import { git, describeFailure, runVerify, checkPolicy, diffSummary, practiceReport } from './verify.mjs';
import { makeWorkDir, syncMirror, loadProjectsAt } from './repo.mjs';
import { verifyDoc } from './identity.mjs';
import { receiptPath, waitsOn } from './project.mjs';
import { reverify, tallyReviews } from './review.mjs';
import { requiredQuorum, reviewableLines, maxRejections, ownerMayApprove } from './quorum.mjs';

/** The submitter's own review counts only for a maintainer merging their own work in a project that allows it. */
const selfCounts = (ctx, receipt, project) => ownerMayApprove(project) && receipt?.signer?.id === ctx.identity?.id;

/**
 * How many approvals a verified submission needs: the larger of what the project asked for at the
 * submission's base and what it asks for on the branch as last fetched. A submitter picks the
 * base, so an old commit must not bring back a rule the project has since tightened, least of
 * all "no review". `auto: false` rules out a merge with no review whatever the manifests say.
 */
async function approvalsNeeded(ctx, r, { auto = true, at: pinnedTip } = {}) {
  const files = r.diff.files.map((f) => f.file);
  const at = pinnedTip || (await git(ctx.mirror.dir, ['rev-parse', `origin/${ctx.mirror.branch}`])).trim();
  const now = (await loadProjectsAt(ctx.mirror.dir, at)).find((p) => p.id === r.project.id);
  // A project that is gone from the branch has no say now, and nothing merges unreviewed for it.
  if (!now) return requiredQuorum(r.project, files);
  // One unread merge for a task at most: once the branch holds a receipt for it, the next one is read.
  const delivered = await git(ctx.mirror.dir, ['ls-tree', '-r', '--name-only', at, '--', `.swarm/receipts/${r.project.id}/${r.task.id}/`]).then((out) => Boolean(out.trim()), () => true);
  // Nor for a task the maintainers have since withdrawn, held back or delivered themselves.
  const offered = now.tasks.some((t) => t.id === r.task.id && t.status === 'ready');
  const lines = auto && offered && !delivered ? reviewableLines(r.diff) : Infinity;
  return Math.max(requiredQuorum(r.project, files, lines), requiredQuorum(now, files, lines));
}

/** True for a submission the project merges without review. The maintainer's pass then spends none on it first. */
export async function needsNoReview(ctx, sub) {
  const head = await ctx.board.fetchSubmission(sub);
  await git(ctx.mirror.dir, ['fetch', '--quiet', 'origin', ctx.mirror.branch]);
  const r = await reverify({ repo: ctx.repo, mirror: ctx.mirror, head, sandbox: 'none', runChecks: false });
  return r.ok && (await approvalsNeeded(ctx, r)) === 0;
}

/** Returns { merged: true } or { merged: false, reason, waiting }, with `rejected` and the receipt when a review blocks it. */
export async function mergeIfReady(ctx, sub, { sandbox, force = false, dryRun = false, runChecks = true }) {
  const head = await ctx.board.fetchSubmission(sub);
  if (head !== sub.head) return { merged: false, waiting: true, reason: 'The submission changed. It needs a fresh review.' };
  // reverify measures the change from origin/<branch>; an earlier API merge in this pass left it stale.
  await git(ctx.mirror.dir, ['fetch', '--quiet', 'origin', ctx.mirror.branch]);
  if (runChecks) step(`Re-verifying ${sub.taskRef} (${sub.id}) in ${sandbox} sandbox`);
  const r = await reverify({ repo: ctx.repo, mirror: ctx.mirror, head, sandbox, runChecks });
  if (r.workDir) removeTree(r.workDir);
  // A receipt that is not properly signed names no worker, so nothing can be said about reviews of it.
  const signed = Boolean(r.receipt) && verifyDoc(r.receipt).ok;
  const tally = signed ? tallyReviews(await ctx.board.reviews(sub), r.receipt, { allowSelf: selfCounts(ctx, r.receipt, r.project) }) : { approvals: 0, rejections: 0 };
  // A review can reject for the very reason the merge stops here (the checks do not pass), so the
  // caller is told about the rejection in every case, not only when the checks were fine.
  const rejection = tally.rejections ? { rejected: true, receipt: r.receipt, project: r.project } : {};
  if (!r.ok) return { merged: false, ...rejection, reason: `Submission is not valid:\n${r.problems.map((p) => `- ${p}`).join('\n')}` };
  if (!r.verify.ok) return { merged: false, ...rejection, reason: `Verification failed:\n${describeFailure(r.verify)}` };
  // No review is needed only for a change whose checks this pass has just run itself.
  const need = await approvalsNeeded(ctx, r, { auto: runChecks });
  log(c.dim(`  reviews: ${tally.approvals} approve, ${tally.rejections} reject; needs ${need}`));
  if (tally.rejections && !force) return { merged: false, ...rejection, reason: 'A reviewer rejected this submission. Read the review, then use --force if you disagree.' };
  if (tally.approvals < need && !force) {
    const who = !sub.mine ? 'Another worker has to run `swarm review` or `swarm maintain`.' : ownerMayApprove(r.project) ? 'This is your own submission: your own review counts here, and the rest has to come from other workers.' : 'This is your own submission, so the approval has to come from another worker.';
    return { merged: false, waiting: true, reason: `Needs ${need} independent approval(s); has ${tally.approvals}. ${who}` };
  }
  // Read just before merging: a GitHub API merge (ours or anyone's) does not update the mirror.
  await git(ctx.mirror.dir, ['fetch', '--quiet', 'origin', ctx.mirror.branch]);
  const tip = (await git(ctx.mirror.dir, ['rev-parse', `origin/${ctx.mirror.branch}`])).trim();
  const now = (await loadProjectsAt(ctx.mirror.dir, tip)).find(p => p.id === r.project.id);
  let integrated;
  if (r.project.retainAcceptedChecks === true || now?.retainAcceptedChecks === true) {
    // GitHub's REST merge pins only the PR head. It cannot compare-and-swap
    // the verified base tree here. Until a required merge-queue check can
    // enforce that guarantee, opt-in projects fail closed on that adapter.
    if (ctx.repo.kind !== 'git') return { merged: false, waiting: true, reason: 'Retained acceptance needs an exact-tree merge gate; this adapter does not provide one.' };
    const currentTask = now?.tasks.find(t => t.id === r.task.id);
    if (!currentTask || currentTask.status !== 'ready' || now.retainAcceptedChecks !== true || now.completedTaskIds.includes(currentTask.id) || waitsOn(currentTask, new Set(now.completedTaskIds))) return { merged: false, waiting: true, reason: 'Retained acceptance task is no longer open under the current contract.' };
    const currentPolicy = checkPolicy(r.diff, now, currentTask);
    if (currentPolicy.length) return { merged: false, reason: `Current task policy rejected the submission:\n${currentPolicy.join('\n')}` };
    const currentNeed = await approvalsNeeded(ctx, r, { auto: runChecks, at: tip });
    const latestTally = async () => tallyReviews(await ctx.board.reviews(sub), r.receipt, {
      allowSelf: selfCounts(ctx, r.receipt, r.project) && selfCounts(ctx, r.receipt, now)
    });
    const currentTally = await latestTally();
    if (currentTally.rejections) return { merged: false, reason: 'A current reviewer rejected the submission.' };
    if (currentTally.approvals < currentNeed) return { merged: false, waiting: true, reason: `Current default branch needs ${currentNeed} independent approval(s); has ${currentTally.approvals}.` };
    integrated = await verifyIntegrated(ctx, sub, r, now, currentTask, tip, sandbox);
    if (!integrated.ok) return { merged: false, reason: integrated.reason };
    const afterChecks = await latestTally();
    if (afterChecks.rejections || afterChecks.approvals < currentNeed) return { merged: false, waiting: true, reason: 'Review quorum changed during integrated verification.' };
  }
  if (dryRun) return { merged: false, waiting: true, reason: 'Ready to merge (dry run, nothing merged).' };
  const merged = await ctx.board.merge(sub, integrated ? { expectedBase: tip, expectedTree: integrated.tree } : undefined);
  if (merged.merged === false) return merged;
  ok(`Merged ${sub.taskRef} → ${merged.where}`);
  if (integrated || r.base === tip) return { merged: true }; // the merged tree is the one just verified
  // The merge stands either way; a check that cannot run is no proof of a regression.
  const regression = await verifyMerged(ctx, r, sandbox).catch((e) => (warn(`Could not check ${ctx.mirror.branch} after the merge: ${e.message.split('\n')[0]}`), null));
  if (regression) fail(`${sub.taskRef} was verified on an older base, and its checks fail on ${ctx.mirror.branch} after the merge:\n${regression}`);
  return regression ? { merged: true, regression } : { merged: true };
}

/** Verify the proposed integrated tree, before publishing the default branch.
 * The local adapter compares both base and tree before pushing.
 */
async function verifyIntegrated(ctx, sub, r, project, task, tip, sandbox) {
  const dir = await makeWorkDir(ctx.repo, ctx.mirror, { name: `integrated-${project.id}-${task.id}`, commit: tip });
  try {
    try {
      await git(dir, ['merge', '--quiet', '--no-ff', '-m', 'Verify integrated candidate', sub.head]);
    } catch {
      return { ok: false, reason: 'Integrated candidate conflicts with the current default branch.' };
    }
    const tree = (await git(dir, ['rev-parse', 'HEAD^{tree}'])).trim();
    const diff = await diffSummary(dir, tip, 'HEAD');
    const receiptFile = receiptPath(r.receipt.project, r.receipt.task, r.receipt.signer.id);
    const files = diff.files.filter(f => f.file !== receiptFile);
    const policy = checkPolicy({ ...diff, files, lines: files.reduce((n, f) => n + f.added + f.removed, 0) }, project, task);
    if (policy.length) return { ok: false, reason: `Integrated candidate violates current task policy:\n${policy.join('\n')}` };
    const practices = await practiceReport(dir, { base: tip, work: 'HEAD', task });
    const problems = practices.findings.filter(f => f.level === 'fail');
    if (problems.length) return { ok: false, reason: `Integrated candidate violates current dependency policy:\n${problems.map(f => f.message).join('\n')}` };
    step('Checking integrated candidate before publishing');
    const v = await runVerify(project, task, { workDir: dir, sandbox, onStep: s => step(`  ${s.name}: ${c.dim(s.run)}`) });
    if (!v.ok) return { ok: false, reason: `Integrated acceptance failed:\n${describeFailure(v)}` };
    // A verifier must not modify tracked inputs and then certify a different tree.
    const changed = await git(dir, ['status', '--porcelain', '--untracked-files=no']);
    if (changed.trim()) return { ok: false, reason: 'Integrated checks changed tracked files.' };
    if ((await git(dir, ['rev-parse', 'HEAD^{tree}'])).trim() !== tree) return { ok: false, reason: 'Integrated checks changed the verified commit.' };
    return { ok: true, tree };
  } finally {
    removeTree(dir);
  }
}

/** Run the merged task's checks on the branch as it is now. Returns the failure text, or null. */
export async function verifyMerged(ctx, r, sandbox) {
  Object.assign(ctx.mirror, await syncMirror(ctx.repo));
  // The checks as the branch states them now: the submission's base may name a step since renamed.
  const project = ctx.mirror.projects.find((p) => p.id === r.project.id);
  const task = project?.tasks.find((t) => t.id === r.task.id);
  if (!task) return null; // the task is gone from the branch, so it has no checks to fail
  step(`Checking ${ctx.mirror.branch} after the merge`);
  const workDir = await makeWorkDir(ctx.repo, ctx.mirror, { name: `merged-${project.id}-${task.id}`, commit: ctx.mirror.base });
  try {
    const v = await runVerify(project, task, { workDir, sandbox, onStep: (s) => step(`  ${s.name}: ${c.dim(s.run)}`) });
    return v.ok ? null : describeFailure(v);
  } finally {
    removeTree(workDir);
  }
}

/**
 * Withdraw a submission that was rejected, so that another worker can take the task.
 *
 * Only rejections the board vouches for count: on GitHub, reviews posted by an account with push
 * access. A signed review proves which key wrote it, not who holds the key, and without this a
 * stranger with a fresh key could close anyone's work. Other rejections still block the merge,
 * as before, and wait for a person.
 *
 * Returns { withdrawn, rejections, stuck }: how often the task's submissions have now been
 * rejected, and whether that parked the task.
 */
export async function withdrawIfRejected(ctx, sub, { receipt, project }) {
  const reviews = await ctx.board.reviews(sub, { trustedOnly: true });
  const tally = tallyReviews(reviews, receipt, { allowSelf: selfCounts(ctx, receipt, project) });
  if (!tally.rejections) return { withdrawn: false };
  // The latest trusted rejection travels with the task, so the next worker learns why: the quotes
  // that were checked against the change when the reviewer recorded any (review.mjs), else its notes
  // (a rejection by the automated checks, or a review from an older Swarm).
  const last = reviews.filter((r) => r.kind === 'review' && r.verdict === 'reject' && r.work === receipt.work && typeof r.notes === 'string' && verifyDoc(r).ok)
    .sort((a, b) => String(a.ts).localeCompare(String(b.ts))).at(-1);
  const reason = Array.isArray(last?.evidence) ? last.evidence.filter((l) => typeof l === 'string').join('\n') : last?.notes;
  // The worker and the commit come from the signed receipt, not from what the submission says about itself.
  const out = await ctx.board.withdraw(sub, { worker: receipt.signer.id, work: receipt.work, reason });
  if (!out) return { withdrawn: false };
  const stuck = out.rejections >= maxRejections(project);
  fail(`Closed ${sub.taskRef} (${sub.id}): rejected in review. ${stuck ? `That is ${out.rejections} rejections, so the task is parked. Fix the task, then run: swarm reopen ${sub.taskRef}` : 'The task is open for another attempt.'}`);
  return { withdrawn: true, rejections: out.rejections, stuck };
}
