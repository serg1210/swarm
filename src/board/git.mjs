// Coordination over plain git, for any forge or a bare repository on disk. Needs push access.
//
//   claims       refs/swarm/claims/<project>/<task>        created with a compare-and-swap push,
//                                                          so exactly one worker wins
//   submissions  refs/heads/swarm/<project>/<task>/<worker>
//   reviews      refs/swarm/reviews/<project>/<task>/<submitter>/<reviewer>
//   rejections   refs/swarm/rejected/<project>/<task>/<work commit>   one per submission that was
//                                                          rejected in review and withdrawn
//
// Claims, reviews and rejections are commits on the empty tree whose message is a JSON document.
// Everyone who can write these refs has push access, so there is nobody less trusted to filter out.
import { randomUUID } from 'node:crypto';
import { run } from '../util.mjs';
import { ClaimLostError } from './claim-error.mjs';
import { git } from '../verify.mjs';

const CLAIMS = 'refs/swarm/claims';
const REVIEWS = 'refs/swarm/reviews';
const REJECTED = 'refs/swarm/rejected';

export class GitBoard {
  kind = 'git';
  unpublished = new Set(); // every task file is claimable; there is nothing to publish first
  rejected = new Map(); // task ref -> submissions rejected in review since it was last reopened

  constructor({ mirror, identity }) {
    this.mirror = mirror;
    this.identity = identity;
  }

  async #docCommit(doc, cwd = this.mirror.dir) {
    const tree = (await git(cwd, ['mktree'], { input: '' })).trim();
    const env = { ...process.env, GIT_AUTHOR_NAME: 'swarm', GIT_AUTHOR_EMAIL: 'swarm@invalid', GIT_COMMITTER_NAME: 'swarm', GIT_COMMITTER_EMAIL: 'swarm@invalid' };
    return (await git(cwd, ['commit-tree', tree, '-m', JSON.stringify(doc)], { env })).trim();
  }

  async #readDocs(prefix) {
    const dir = this.mirror.dir;
    await git(dir, ['fetch', '--quiet', '--prune', 'origin', `+${prefix}/*:${prefix}/*`]);
    const out = await git(dir, ['for-each-ref', '--format=%(refname) %(objectname)', prefix]);
    const docs = [];
    for (const line of out.split('\n').filter(Boolean)) {
      const [ref, sha] = line.split(' ');
      try {
        docs.push({ ref, sha, doc: JSON.parse(await git(dir, ['log', '-1', '--format=%B', sha])) });
      } catch {
        /* not one of ours */
      }
    }
    return docs;
  }

  /** Map of task ref -> live claims. Also counts the rejected submissions per task. */
  async claims() {
    this.rejected = new Map();
    for (const { doc } of await this.#readDocs(REJECTED)) this.rejected.set(doc.task, (this.rejected.get(doc.task) || 0) + 1);
    const live = new Map();
    for (const { ref, sha, doc } of await this.#readDocs(CLAIMS)) {
      if (new Date(doc.exp) < new Date()) continue;
      const list = live.get(doc.task) || [];
      list.push({ worker: doc.worker, exp: doc.exp, ref, sha, mine: doc.worker === this.identity?.id });
      live.set(doc.task, list);
    }
    for (const s of await this.submissions()) {
      const list = live.get(s.taskRef) || [];
      const own = list.find((c) => c.worker.startsWith(s.worker));
      if (own) own.submitted = true;
      else list.push({ worker: s.worker, submitted: true });
      live.set(s.taskRef, list);
    }
    return live;
  }

  async claim({ project, task }) {
    const ref = `${CLAIMS}/${task.ref}`;
    const exp = new Date(Date.now() + project.claimTtlMinutes * 60_000).toISOString();
    const sha = await this.#docCommit({ task: task.ref, worker: this.identity.id, exp, attempt: randomUUID() });
    const existing = (await this.#readDocs(CLAIMS)).find((d) => d.ref === ref);
    if (existing && new Date(existing.doc.exp) > new Date()) return null;
    // Respect an explicit replication allowance while preventing the same
    // worker from spending another attempt on its own pending submission.
    const full = async () => {
      const pending = (await this.submissions()).filter(s => s.taskRef === task.ref);
      const limit = Number.isSafeInteger(project.replication) && project.replication > 0 ? project.replication : 1;
      return pending.some(s => s.mine) || pending.length >= limit;
    };
    if (await full()) return null;
    // Empty expected value means "the ref must not exist"; otherwise swap out the expired claim.
    const lease = `--force-with-lease=${ref}:${existing ? existing.sha : ''}`;
    const res = await run('git', ['push', '--quiet', lease, 'origin', `${sha}:${ref}`], { cwd: this.mirror.dir });
    if (res.code !== 0) return null;
    // A submission can arrive after the initial queue snapshot, but before this grant.
    try {
      if (!(await full())) return { ref, sha };
    } catch (error) {
      await this.release({ ref, sha });
      throw error;
    }
    await this.release({ ref, sha });
    return null;
  }

  async release(handle) {
    if (!handle) return;
    await run('git', ['push', '--quiet', `--force-with-lease=${handle.ref}:${handle.sha}`, 'origin', `:${handle.ref}`], { cwd: this.mirror.dir });
  }

  /** Can work done here be submitted? A push that sends nothing answers it. See GitHubBoard.access. */
  async access() {
    const res = await run('git', ['push', '--dry-run', '--quiet', 'origin', `${this.mirror.base}:refs/heads/swarm/access-check`], {
      cwd: this.mirror.dir,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
      timeoutMs: 60_000,
    });
    return res.code === 0 ? { ok: true, route: 'direct' } : { ok: false, reason: `the project's git remote refused a push (${(res.stderr || '').trim().split('\n')[0] || 'no reason given'})` };
  }

  /** Tells the next worker's agent that earlier submissions did not get through review. */
  hints(taskRef) {
    const n = this.rejected.get(taskRef);
    return { failures: n ? { review: n } : {} };
  }

  branchFor(task) {
    return `swarm/${task.ref}/${this.identity.id.slice(0, 8)}`;
  }

  async submit({ workDir, branch, claim, task }) {
    if (!claim?.sha || claim.ref !== `${CLAIMS}/${task.ref}` || branch !== this.branchFor(task)) throw new ClaimLostError();
    const target = `refs/heads/${branch}`;
    const head = (await git(workDir, ['rev-parse', `${branch}^{commit}`])).trim();
    const outcome = { id: branch, where: `branch ${branch}` };
    const observe = async () => {
      const published = (await this.submissions()).find(s => s.id === branch);
      const grant = (await this.#readDocs(CLAIMS)).find(d => d.ref === claim.ref);
      // A retry after a lost response may observe the exact already-published work.
      // Never overwrite a different branch or release a replacement attempt.
      if (published?.head === head) {
        if (grant?.doc.submission === head && grant.doc.claim === claim.sha && grant.doc.worker === this.identity.id) {
          await this.release({ ref: grant.ref, sha: grant.sha });
        }
        return { published: true };
      }
      if (published || !grant || grant.sha !== claim.sha || grant.doc.task !== task.ref ||
          grant.doc.worker !== this.identity.id || grant.doc.submission ||
          !(Date.parse(grant.doc.exp) > Date.now())) throw new ClaimLostError();
      return { grant };
    };
    const { published, grant } = await observe();
    if (published) return outcome;
    // Transition the grant (non-deletion) and create the submission in ONE atomic push.
    // Deleting an already absent ref can be treated as a no-op by Git; a new marker
    // forces the server to compare the exact old object even if the grant disappeared.
    const marker = await this.#docCommit({ ...grant.doc, exp: new Date(0).toISOString(), claim: claim.sha, submission: head, publication: randomUUID() }, workDir);
    if (!(Date.parse(grant.doc.exp) > Date.now())) throw new ClaimLostError();
    try {
      await git(workDir, ['push', '--quiet', '--atomic', `--force-with-lease=${claim.ref}:${claim.sha}`,
        `--force-with-lease=${target}:`, 'origin', `${head}:${target}`, `${marker}:${claim.ref}`]);
    } catch (err) {
      // A failed transport may hide a successful transaction. Only exact head
      // reconciliation counts. A different/missing grant is a permanent refusal.
      if ((await observe()).published) return outcome;
      throw err;
    }
    await this.release({ ref: claim.ref, sha: marker });
    return outcome;
  }

  async submissions() {
    const out = await git(this.mirror.dir, ['ls-remote', 'origin', 'refs/heads/swarm/*']);
    return out
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const [head, ref] = line.split('\t');
        const branch = ref.replace('refs/heads/', '');
        const [, project, task, worker] = branch.split('/');
        return { id: branch, taskRef: `${project}/${task}`, worker, head, mine: Boolean(this.identity?.id.startsWith(worker)) };
      });
  }

  /** Make the submission's commits available in the mirror; returns the head sha. */
  async fetchSubmission(sub) {
    await git(this.mirror.dir, ['fetch', '--quiet', 'origin', `refs/heads/${sub.id}`]);
    return (await git(this.mirror.dir, ['rev-parse', 'FETCH_HEAD'])).trim();
  }

  async postReview(sub, review) {
    const sha = await this.#docCommit(review);
    const ref = `${REVIEWS}/${sub.taskRef}/${sub.worker}/${this.identity.id.slice(0, 8)}`;
    await git(this.mirror.dir, ['push', '--quiet', '--force', 'origin', `${sha}:${ref}`]);
    return { where: ref };
  }

  async reviews(sub) {
    const prefix = `${REVIEWS}/${sub.taskRef}/${sub.worker}/`;
    return (await this.#readDocs(REVIEWS)).filter((d) => d.ref.startsWith(prefix)).map((d) => d.doc);
  }

  /** Deletions, as push refspecs, for a submission's branch and the reviews of it. */
  async #submissionRefs(sub) {
    const stale = [`:refs/heads/${sub.id}`];
    const reviews = await git(this.mirror.dir, ['ls-remote', 'origin', `${REVIEWS}/${sub.taskRef}/${sub.worker}/*`]);
    for (const line of reviews.split('\n').filter(Boolean)) stale.push(`:${line.split('\t')[1]}`);
    return stale;
  }

  async #rejectionRefs(taskRef) {
    const out = await git(this.mirror.dir, ['ls-remote', 'origin', `${REJECTED}/${taskRef}/*`]);
    return out.split('\n').filter(Boolean).map((line) => line.split('\t')[1]);
  }

  /**
   * Remove a submission that was rejected in review, so its task is offered again, and leave a
   * record of the rejection. The record is named after the work commit, so it is written once
   * however often this runs. Returns how many submissions for the task have been rejected.
   */
  async withdraw(sub, { worker = sub.worker, work = sub.head } = {}) {
    const dir = this.mirror.dir;
    const sha = await this.#docCommit({ kind: 'reject', task: sub.taskRef, work, worker, by: this.identity.id, ts: new Date().toISOString() });
    await git(dir, ['push', '--quiet', '--force', 'origin', `${sha}:${REJECTED}/${sub.taskRef}/${work}`]);
    // Unlike the tidy-up after a merge, this must not fail quietly: the task opens only if the branch is gone.
    await git(dir, ['push', '--quiet', 'origin', ...(await this.#submissionRefs(sub))]);
    return { where: `branch ${sub.id}`, rejections: (await this.#rejectionRefs(sub.taskRef)).length };
  }

  /** Maintainers: offer a parked task to workers again. The count of rejections starts over. */
  async reopen(task) {
    const refs = await this.#rejectionRefs(task.ref);
    if (refs.length) await git(this.mirror.dir, ['push', '--quiet', 'origin', ...refs.map((r) => `:${r}`)]);
  }

  async merge(sub, { expectedBase, expectedTree } = {}) {
    const dir = this.mirror.dir;
    const branch = this.mirror.branch;
    await git(dir, ['fetch', '--quiet', 'origin', branch, `refs/heads/${sub.id}`]);
    if (expectedBase && (await git(dir, ['rev-parse', `origin/${branch}`])).trim() !== expectedBase) {
      return { merged: false, waiting: true, reason: 'The default branch changed after integrated verification.' };
    }
    await git(dir, ['checkout', '--quiet', '--detach', `origin/${branch}`]);
    // The mirror is separate from the worker checkout. Supply only missing
    // identity fields for this merge, leaving normal Git overrides intact.
    const defaults = [];
    for (const [key, value] of [['user.name', 'Swarm worker'], ['user.email', 'swarm-worker@users.noreply.github.com']]) {
      const configured = await run('git', ['config', '--get', key], { cwd: dir });
      if (configured.code === 1) defaults.push('-c', key + '=' + value);
    }
    await git(dir, [...defaults, 'merge', '--quiet', '--no-ff', '-m', `Merge swarm submission ${sub.id}`, sub.head]);
    if (expectedTree && (await git(dir, ['rev-parse', 'HEAD^{tree}'])).trim() !== expectedTree) {
      return { merged: false, waiting: true, reason: 'The merge tree differs from the verified integrated tree.' };
    }
    // A normal fast-forward is not a compare-and-swap if an administrator
    // rewinds the branch between fetch and push; pin the exact base explicitly.
    if (expectedBase) {
      // Publish and remove only the *exact* verified submission atomically.
      // Never blindly delete reviews/rejections after publication: a concurrent
      // writer may have replaced them. Receipts, not these refs, close the task.
      try {
        await git(dir, ['push', '--quiet', '--atomic',
          `--force-with-lease=refs/heads/${branch}:${expectedBase}`,
          `--force-with-lease=refs/heads/${sub.id}:${sub.head}`,
          'origin', `HEAD:refs/heads/${branch}`, `:refs/heads/${sub.id}`]);
      } catch {
        return { merged: false, waiting: true, reason: 'Could not publish the verified tree against the expected base and submission; reverify.' };
      }
      return { where: branch };
    }
    await git(dir, ['push', '--quiet', 'origin', `HEAD:refs/heads/${branch}`]);
    // Leave no refs behind: the work is in the default branch now, the receipt is the record.
    const stale = [...(await this.#submissionRefs(sub)), ...(await this.#rejectionRefs(sub.taskRef)).map((r) => `:${r}`)];
    await run('git', ['push', '--quiet', 'origin', ...stale], { cwd: dir });
    return { where: branch };
  }
}
