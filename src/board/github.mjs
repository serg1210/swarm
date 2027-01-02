// Coordination over GitHub, through `gh api`. No server, no tokens handled by Swarm.
//
// Only GitHub's REST API is used. Claude Code cloud sessions reach GitHub through a proxy that
// rejects GraphQL, which rules out `gh pr`, `gh issue` and `gh repo view`; REST works both there
// and on a laptop, so there is one code path.
//
// Pull requests are expensive for maintainers, so they are reserved for work that already
// passed verification. Everything before that is an append-only log on one issue per task:
//
//   task issue   "[swarm] <project>/<task>: ..." opened by a maintainer (`swarm sync`). The task
//                file in the repository stays the source of truth; the issue is the log.
//   claim        a signed comment on that issue. GitHub orders comments, so the earliest live
//                claim wins. Claims expire; the clock is GitHub's comment timestamp.
//   release      a signed comment by the same worker, optionally naming the verify step that
//                failed. Later workers are told which checks tripped others up.
//   progress     one signed comment per claim, edited in place (PATCH) as the worker moves, so
//                the site can show what each agent is on. It never decides who holds a task.
//   submission   a pull request, opened only after verification passed on the worker's machine
//   review       a pull request comment carrying a signed review document
//   reject       a signed comment on the task issue by someone with push access, written when a
//                rejected pull request is closed. The task opens again; after the project's
//                `review.maxRejections` of these it is parked until a maintainer posts `reopen`.
//
// Volunteers without push access work from their own fork.
import { hasProtocolReference, protocolUrl, startHere, guideBody, guideMarker, guideTitle } from '../protocol.mjs';
import { must, run, warn } from '../util.mjs';
import { signDoc, verifyDoc } from '../identity.mjs';
import { issueSource } from '../import-issue.mjs';
import { agentRole, waitsOn } from '../project.mjs';
import { git } from '../verify.mjs';
import { reportMarkdown } from '../report.mjs';
import { REVIEW_MARK, REVIEW_SECTION, reviewDocument } from './review-comment.mjs';
import { rubricLine } from '../review.mjs';
import { previewCommand } from '../first.mjs';
import { validateRepo } from '../sponsor.mjs';
import { TITLE, isTrusted, taskLogRef, readPages, openIssues } from './task-logs.mjs';

const trustedGuide = row => !row.pull_request && isTrusted(row) &&
  (row.body?.includes(guideMarker) || (row.body?.includes(protocolUrl) && !TITLE.test(row.title)));

const MARK = /<!-- swarm:(claim|release|reject|reopen|progress) ([A-Za-z0-9+/=]+) -->/;
const WORKER_MARK = /<!-- swarm:worker ([0-9a-f]{16}) -->/;
const encode = (doc) => Buffer.from(JSON.stringify(doc)).toString('base64');

/** The task's source issue when it is an issue of this repository, else null. */
export function sourceIssueOf(task, repo) {
  const url = typeof task?.sourceIssue === 'string' ? task.sourceIssue : '';
  return url.toLowerCase().startsWith(`https://github.com/${String(repo).toLowerCase()}/issues/`) && /\/issues\/[1-9]\d*$/.test(url) ? url : null;
}

// The issue branch is shared by all planners pushing to the same repository.
// An empty expected value requires the ref to be absent, even for fast forwards.
export async function pushDraftBranch(workDir, remote, branch) {
  const ref = 'refs/heads/' + branch;
  await git(workDir, ['push', '--quiet', '--force-with-lease=' + ref + ':', remote, branch + ':' + ref]);
}

/** Parse a claim or release marker out of a comment body. Returns a verified doc or null. */
export function parseMarker(body, taskRef) {
  const m = MARK.exec(body || '');
  if (!m) return null;
  try {
    const doc = JSON.parse(Buffer.from(m[2], 'base64').toString('utf8'));
    if (doc.kind !== m[1] || doc.task !== taskRef || !verifyDoc(doc).ok) return null;
    return doc;
  } catch {
    return null;
  }
}

// Review notes carried in a reject note: enough to say why, short enough to stay a hint.
const REASON_MAX = 1500;

/**
 * Replay a task issue's comments, oldest first.
 * Returns the live claims in winning order, how often each verify step failed before, and how
 * many submissions were rejected in review since the task was last reopened.
 * Only signed markers count, and a worker can release only its own claim. `reject` and `reopen`
 * count only in a comment marked `trusted` (written by someone with push access): anyone can
 * sign a marker, and these two decide whether a task is still offered to workers.
 */
export function resolveClaims(comments, { taskRef, ttlMinutes, now = Date.now(), knownSteps = [] }) {
  let live = [];
  const failures = {};
  let rejected = new Set(); // work commits, so one submission is never counted twice
  let reason = null; // the latest trusted rejection's review notes, shown to the next worker
  const steps = new Set([...knownSteps, 'policy', 'practices', 'agent']);
  for (const c of comments) {
    const doc = parseMarker(c.body, taskRef);
    if (!doc) continue;
    const worker = doc.signer.id;
    if (doc.kind === 'claim') {
      const exp = new Date(c.createdAt).getTime() + ttlMinutes * 60_000;
      live = live.filter((x) => x.worker !== worker);
      if (exp > now) live.push({ worker, commentId: c.id, exp: new Date(exp).toISOString(), at: c.createdAt, login: c.login });
    } else if (doc.kind === 'release') {
      live = live.filter((x) => x.worker !== worker);
      // The step name is fed to other workers' agents, so it must be one we already know.
      if (steps.has(doc.failedStep)) failures[doc.failedStep] = (failures[doc.failedStep] || 0) + 1;
    } else if (doc.kind === 'reject' && c.trusted) {
      if (typeof doc.work === 'string') rejected.add(doc.work);
      // The latest rejection's reason or none: an older attempt's reason says nothing about this one.
      reason = typeof doc.reason === 'string' && doc.reason.trim() ? doc.reason.trim().slice(0, REASON_MAX) : null;
      // A worker's claim is not released when it submits, so it would otherwise hold the task
      // until it lapsed, long after the submission it stood for was closed.
      live = live.filter((x) => x.worker !== doc.worker);
    } else if (doc.kind === 'reopen' && c.trusted) {
      rejected = new Set();
      reason = null;
    }
    // `progress` only tells the site what a worker is doing; it changes no claim.
  }
  if (rejected.size) failures.review = rejected.size;
  return { live, failures, rejections: rejected.size, reason };
}

const CLOUD = process.env.CLAUDE_CODE_REMOTE === 'true';

export class GitHubBoard {
  kind = 'github';
  unpublished = new Set();
  rejected = new Map(); // task ref -> submissions rejected in review since it was last reopened

  constructor({ repo, mirror, identity }) {
    this.repo = repo; // "owner/name"
    this.mirror = mirror;
    this.identity = identity;
    this.issues = new Map();
  }

  wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * One REST call. `body` is sent as JSON. Returns the parsed response (or null for 204).
   * When GitHub is briefly unavailable the call is repeated up to three times, unless `retry` is
   * false. A secondary rate limit is a refusal: nothing was done, so any call may be repeated.
   * After a 5xx a write may have been made all the same, so only a read is.
   */
  async api(method, endpoint, body, { retry = true } = {}) {
    const args = ['api', '-X', method, endpoint, '-H', 'Accept: application/vnd.github+json'];
    if (body !== undefined) args.push('--input', '-');
    for (let tries = 0; ; tries++) {
      let out;
      try {
        out = await must('gh', args, body !== undefined ? { input: JSON.stringify(body) } : {});
      } catch (err) {
        const refused = /secondary rate limit/i.test(err.message);
        const down = method === 'GET' && /HTTP 50[0234]\b/.test(err.message);
        const seconds = refused ? [20, 40, 60] : down ? [1, 2, 4] : [];
        if (!retry || tries >= seconds.length) throw err;
        if (refused) warn(`GitHub asked for fewer requests. Trying again in ${seconds[tries]}s.`);
        await this.wait(seconds[tries] * 1000);
        continue;
      }
      return out.trim() ? JSON.parse(out) : null;
    }
  }

  get repoPath() {
    return `repos/${this.repo}`;
  }

  async login() {
    this._login ??= (await this.api('GET', 'user')).login;
    return this._login;
  }

  async canPush() {
    this._push ??= Boolean((await this.api('GET', this.repoPath)).permissions?.push);
    return this._push;
  }

  /** Where a push to "owner/name" goes, and the git options that let gh supply the credential. */
  async #pushUrl(target) {
    const proto = CLOUD ? 'https' : (await run('gh', ['config', 'get', 'git_protocol', '-h', 'github.com'])).stdout.trim();
    const ssh = proto === 'ssh';
    // On a laptop gh supplies the https credential, so Swarm never handles a token. In a cloud
    // session the GitHub proxy does, and a helper of ours would only get in its way.
    return { url: ssh ? `git@github.com:${target}.git` : `https://github.com/${target}.git`, helper: !ssh && !CLOUD ? '!gh auth git-credential' : null };
  }

  /**
   * Git remote to push work to: the project itself for people with push access, otherwise the
   * volunteer's fork (created on first use).
   */
  async #pushRemote(workDir) {
    let target = this.repo; // "owner/name" to push to
    if (!(await this.canPush())) target = await this.#fork();
    const { url, helper } = await this.#pushUrl(target);
    await run('git', ['remote', 'remove', 'swarm-push'], { cwd: workDir });
    await git(workDir, ['remote', 'add', 'swarm-push', url]);
    if (helper) await git(workDir, ['config', 'credential.https://github.com.helper', helper]);
    return { remote: 'swarm-push', owner: target.split('/')[0] };
  }

  /**
   * Can work done here be submitted? Asked before any quota is spent, so nobody's agent does a
   * task that then has nowhere to go. It ends with a push that sends nothing (`--dry-run`):
   * GitHub answers that only for someone allowed to write, which also catches an expired login,
   * a read-only token and a session whose GitHub connection does not cover this repository.
   * With `prepare` the volunteer's fork is created if it is needed; without it nothing changes.
   */
  async access({ prepare = false } = {}) {
    const no = (reason) => ({ ok: false, reason });
    if (!CLOUD && (await run('gh', ['api', 'user', '-q', '.login'])).code !== 0) return no('the GitHub login here is missing or expired');
    let push;
    try {
      push = await this.canPush();
    } catch {
      return no(`${this.repo} is out of reach for the GitHub login here`);
    }
    let target = this.repo;
    if (!push) {
      if (process.env.SWARM_FORK) target = process.env.SWARM_FORK;
      else if (CLOUD) return no(`this cloud session has no write access to ${this.repo} or to a fork of it`);
      else if (!prepare) return { ok: true, route: 'fork' };
      else {
        try {
          target = await this.#fork();
        } catch (err) {
          return no(String(err.message).trim().split('\n')[0]);
        }
      }
    }
    const { url, helper } = await this.#pushUrl(target);
    const opts = helper ? ['-c', 'credential.https://github.com.helper=', '-c', `credential.https://github.com.helper=${helper}`] : [];
    const res = await run('git', [...opts, 'push', '--dry-run', '--quiet', url, `${this.mirror.base}:refs/heads/swarm/access-check`], {
      cwd: this.mirror.dir,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
      timeoutMs: 60_000,
    });
    if (res.code !== 0) return no(`GitHub refused a push to ${target} (${(res.stderr || '').trim().split('\n')[0].replace(/^remote:\s*/, '') || 'no reason given'})`);
    return { ok: true, route: push ? 'direct' : 'fork' };
  }

  /**
   * The volunteer's fork, as "owner/name", created if needed.
   * GitHub creates forks in the background and may name one differently when the name is taken,
   * so the name comes from the API's answer and the fork is polled until it exists.
   */
  async #fork() {
    if (process.env.SWARM_FORK) return process.env.SWARM_FORK; // for sessions that cannot create one
    if (this._fork) return this._fork;
    let fork;
    try {
      fork = await this.api('POST', `${this.repoPath}/forks`, {});
    } catch (err) {
      throw new Error(`You cannot push to ${this.repo} and creating a fork failed. Fork it on GitHub, then retry (or set SWARM_FORK=you/fork).\n${err.message}`);
    }
    const name = fork.full_name;
    for (let i = 0; i < 20; i++) {
      if ((await run('gh', ['api', `repos/${name}/git/refs/heads/${this.mirror.branch}`])).code === 0) return (this._fork = name);
      await new Promise((r) => setTimeout(r, 3000));
    }
    throw new Error(`Your fork ${name} was requested but is not ready yet. Wait a minute and run again.`);
  }

  #pages(path, options) {
    return readPages(path, endpoint => this.api('GET', endpoint, undefined, options));
  }

  /** Task issues opened by a maintainer (or by the repository's own Actions bot), by task ref. */
  async #taskIssues() {
    const list = await this.#pages(this.repoPath + openIssues);
    this.guidePublished = list.some(trustedGuide);
    const issues = new Map();
    for (const n of list) {
      const ref = taskLogRef(n);
      if (!ref || issues.has(ref)) continue; // the oldest issue for a task is the log
      issues.set(ref, { number: n.number, url: n.html_url, hasProtocol: Boolean(n.body?.includes(protocolUrl)), comments: n.comments ? await this.#log(n.number) : [] });
    }
    return issues;
  }

  /** The comments on a task issue, oldest first, each marked with whether a maintainer wrote it. */
  async #log(number, options) {
    const comments = await this.#pages(`${this.repoPath}/issues/${number}/comments?per_page=100`, options);
    return comments.map((c) => ({ id: c.id, body: c.body, createdAt: c.created_at, trusted: isTrusted(c), login: c.user?.login }));
  }

  async #openPrs() {
    return this.#swarmPrs(await this.#pages(`${this.repoPath}/pulls?state=open&per_page=100&sort=created&direction=asc`));
  }

  /** Recently closed Swarm submissions, newest first, with whether each was merged. */
  async #closedPrs() {
    return this.#swarmPrs(await this.api('GET', `${this.repoPath}/pulls?state=closed&per_page=100&sort=updated&direction=desc`));
  }

  #swarmPrs(list) {
    return list
      .map((pr) => {
        const m = TITLE.exec(pr.title);
        if (!m) return null;
        return {
          number: pr.number,
          url: pr.html_url,
          headRefOid: pr.head.sha,
          headRefName: pr.head.ref,
          sameRepo: pr.head.repo?.full_name === this.repo,
          taskRef: `${m[1]}/${m[2]}`,
          worker: WORKER_MARK.exec(pr.body || '')?.[1] || `gh:${pr.user?.login}`,
          createdAt: pr.created_at,
          login: pr.user?.login,
          merged: Boolean(pr.merged_at),
        };
      })
      .filter(Boolean);
  }

  #resolve(project, task, issue, closed = []) {
    const r = resolveClaims(issue.comments, { taskRef: task.ref, ttlMinutes: project.claimTtlMinutes, knownSteps: [...project.verify, ...task.verify].map((s) => s.name) });
    // A claim stays up after its worker submits. When that submission is closed without merging, the
    // claim it stood for ends with it. Only a pull request from the GitHub account that posted the
    // claim counts: the worker id in a pull request's body is whatever its author wrote.
    const ended = (c) => closed.some((pr) => pr.taskRef === task.ref && !pr.merged && pr.worker === c.worker && pr.login && pr.login === c.login && Date.parse(c.at) <= Date.parse(pr.createdAt));
    return { ...r, live: r.live.filter((c) => !ended(c)) };
  }

  /** Map of task ref -> live claims and open submissions. Also records which tasks have no issue yet. */
  async claims(projects = this.mirror.projects) {
    this.issues = await this.#taskIssues();
    this.unpublished = new Set();
    this.failures = new Map();
    this.rejected = new Map();
    this.reasons = new Map();
    const live = new Map();
    // shortcut: only the 100 most recently updated closed pull requests; an older one's claim simply runs out.
    const closed = await this.#closedPrs().catch(() => []);
    for (const project of projects) {
      for (const task of project.tasks) {
        const issue = this.issues.get(task.ref);
        if (!issue) {
          this.unpublished.add(task.ref);
          continue;
        }
        const r = this.#resolve(project, task, issue, closed);
        this.failures.set(task.ref, r.failures);
        if (r.rejections) this.rejected.set(task.ref, r.rejections);
        if (r.reason) this.reasons.set(task.ref, r.reason);
        if (r.live.length) live.set(task.ref, r.live.map((c) => ({ ...c, mine: c.worker === this.identity?.id })));
      }
    }
    for (const pr of await this.#openPrs()) {
      const list = (live.get(pr.taskRef) || []).filter((c) => c.worker !== pr.worker);
      list.push({ worker: pr.worker, number: pr.number, submitted: true, mine: pr.worker === this.identity?.id });
      live.set(pr.taskRef, list);
    }
    return live;
  }

  /** How often each verify step failed for earlier workers on this task, and why review last rejected it. */
  hints(taskRef) {
    const review = this.reasons?.get(taskRef);
    return { failures: this.failures?.get(taskRef) || {}, ...(review ? { review } : {}) };
  }

  branchFor(task) {
    return `swarm/${task.ref}/${this.identity.id.slice(0, 8)}`;
  }

  async #comment(issue, kind, fields, text) {
    const doc = signDoc({ kind, ...fields, ts: new Date().toISOString() }, this.identity);
    const body = `${text}\n\n<!-- swarm:${kind} ${encode(doc)} -->`;
    return this.api('POST', `${this.repoPath}/issues/${issue.number}/comments`, { body });
  }

  // A direct PR can appear after a worker checked in. Re-read all open pages
  // before publishing. This advisory check cannot serialize GitHub writes.
  async #directOverlap(task) {
    if (!task.sourceIssue) return null;
    const source = issueSource(task.sourceIssue);
    if (source.repo !== this.repo.toLowerCase()) return null;
    const pulls = await this.#pages(this.repoPath + '/pulls?state=open&per_page=100&sort=created&direction=asc');
    for (const pr of pulls) {
      if (pr.state === 'closed' || TITLE.exec(pr.title)?.slice(1).join('/') === task.ref) continue;
      // Body mentions alone are not evidence of competing implementation.
      const links = (pr.body || '').matchAll(/\b(?:refs?|fix(?:es|ed)?|close[sd]?|resolve[sd]?)\s*:?\s+(\S+)/gi);
      const text = [pr.title, ...Array.from(links, m => m[1])].join('\n');
      const refs = /(?:^|[\s([<{:,])(?:(?:https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/issues\/)|(?:([\w.-]+\/[\w.-]+)?#))([1-9]\d*)\b/gi;
      for (const [, urlRepo, shortRepo, number] of text.matchAll(refs)) {
        const repo = (urlRepo || shortRepo || source.repo).toLowerCase();
        if (repo === source.repo && Number(number) === source.number) {
          return { pull: pr.number, issue: source.number };
        }
      }
    }
    return null;
  }

  async claim({ project, task }) {
    if (await this.#directOverlap(task)) return null;
    const issue = this.issues.get(task.ref) || (await this.#taskIssues()).get(task.ref);
    if (!issue) return null;
    const handle = { issue, task: task.ref };
    // An old log may predate sync's guide. Use the existing claim write so a
    // volunteer never needs permission to edit a README or open a separate issue.
    const linked = await hasProtocolReference(this.mirror) || this.guidePublished || issue.hasProtocol ||
      issue.comments?.some(c => c.body?.includes(protocolUrl) && parseMarker(c.body, task.ref)?.kind === 'claim');
    const notice = linked ? '' : startHere + '\n\n';
    const posted = await this.#comment(issue, 'claim', { task: task.ref }, notice + `Claimed by Swarm worker \`${this.identity.id}\` (${this.identity.handle}). The claim lapses after ${project.claimTtlMinutes} minutes.`);
    if (Number.isSafeInteger(posted?.id)) handle.commentId = posted.id;
    // Earliest live claim wins. Re-read the log and see where ours landed.
    const fresh = (await this.#taskIssues()).get(task.ref);
    const closed = await this.#closedPrs().catch(() => []);
    const order = fresh ? this.#resolve(project, task, fresh, closed).live.map((c) => c.worker) : [];
    const submitted = (await this.#openPrs()).filter((pr) => pr.taskRef === task.ref && pr.worker !== this.identity.id).length;
    const position = order.indexOf(this.identity.id);
    if (position === -1 || position + submitted >= project.replication) {
      await this.release(handle);
      return null;
    }
    return handle;
  }

  /**
   * Publish the step a worker is on: one signed comment per claim, posted after the claim and
   * then edited in place. Updates for one claim run in order; a failure is swallowed, so progress
   * never fails a task. Returns a promise the caller need not wait for.
   */
  progress(handle, { phase, status, step, total, agent, role }) {
    agentRole(role);
    if (!handle?.issue) return Promise.resolve();
    this.progressLog ??= new WeakMap();
    const entry = this.progressLog.get(handle) || { id: null, queue: Promise.resolve() };
    this.progressLog.set(handle, entry);
    const once = { retry: false }; // a newer update follows, so never wait to send this one
    const write = async () => {
      const claimId = handle.commentId;
      // A shell or restarted connector gets a fresh board. Only resume this
      // worker's signed progress on this claim, never an arbitrary saved edit URL.
      if (!entry.id && handle.resumeProgress) {
        // Older releases did not store the claim ID. A new shell process
        // cannot safely identify that run, so never post a fresh comment for it.
        if (!Number.isSafeInteger(claimId) || claimId <= 0) return;
        const log = await this.#log(handle.issue.number, once);
        const claim = log.find(c => c.id === claimId);
        const original = parseMarker(claim?.body, handle.task);
        if (original?.kind !== 'claim' || original.signer.id !== this.identity.id || !claim.login) return;
        entry.id = log.find(c => {
          if (c.id <= claimId || c.login !== claim.login) return false;
          const doc = parseMarker(c.body, handle.task);
          return doc?.kind === 'progress' && doc.claimId === claimId && doc.signer.id === this.identity.id;
        })?.id;
      }
      const doc = signDoc({ kind: 'progress', task: handle.task, ...(claimId && { claimId }), ...(agent && { agent }), ...(role && { role }), phase, status, step, total, ts: new Date().toISOString() }, this.identity);
      const counter = step && total ? ` (step ${step} of ${total})` : '';
      const body = `Swarm worker \`${this.identity.id}\`: ${status}${counter}\n\n<!-- swarm:progress ${encode(doc)} -->`;
      if (entry.id) await this.api('PATCH', `${this.repoPath}/issues/comments/${entry.id}`, { body }, once);
      else entry.id = (await this.api('POST', `${this.repoPath}/issues/${handle.issue.number}/comments`, { body }, once))?.id ?? null;
    };
    entry.queue = entry.queue.then(write).catch(() => {});
    return entry.queue;
  }

  /** Give the task back. `failedStep` (a verify step name, "policy" or "agent") is shared with later workers. */
  async release(handle, { failedStep } = {}) {
    if (!handle?.issue) return;
    const text = failedStep ? `Released by worker \`${this.identity.id}\`: did not get past \`${failedStep}\`. Nothing was pushed.` : `Released by worker \`${this.identity.id}\`.`;
    await this.#comment(handle.issue, 'release', { task: handle.task, failedStep }, text).catch(() => {});
  }

  async submit({ workDir, branch, claim, project, task, receipt, summary, approvalsNeeded }) {
    try {
      const overlap = await this.#directOverlap(task);
      if (overlap) throw Error('Reconcile PR #' + overlap.pull + ' for source issue #' + overlap.issue + ' before submission.');
    } catch (cause) {
      throw Object.assign(new Error('Cannot clear source issue for submission. ' + cause.message, { cause }),
        { code: 'SWARM_DIRECT_OVERLAP' });
    }
    const { remote, owner } = await this.#pushRemote(workDir);
    await git(workDir, ['push', '--quiet', '--force', remote, `${branch}:refs/heads/${branch}`]);
    const body = [
      `Swarm submission for \`${task.ref}\`: **${task.title}** (task log: #${claim.issue.number})`,
      '',
      'This pull request exists because verification already passed on the worker\'s machine. CI now repeats it from the base branch\'s rules.',
      '',
      summary ? `### Agent summary\n\n${summary.slice(0, 6000)}` : '',
      '',
      '### Receipt',
      '',
      `- worker \`${receipt.signer.id}\` (${receipt.signer.handle})`,
      `- agent \`${receipt.agent.runner}\` / \`${receipt.agent.model}\`, ${receipt.attempts} attempt(s), ${costText(receipt.usage)}`,
      `- verified locally in \`${receipt.sandbox}\` sandbox: ${receipt.verify.map((v) => `\`${v.name}\``).join(', ')}`,
      `- ${receipt.filesChanged} file(s), ${receipt.linesChanged} line(s) changed`,
      '',
      // "Contribution report": what produced the change, as signed in the receipt.
      ...(receipt.report ? [...reportMarkdown(receipt.report, { attempts: receipt.attempts }), ''] : []),
      approvalsNeeded === 0
        ? 'This project merges a small change to these paths without review, once the checks pass again on the maintainer\'s machine (`swarm maintain`).'
        : `Merging needs ${approvalsNeeded ?? project.review.quorum} approval(s) from other workers' agents (\`swarm review\` or \`swarm maintain\`).`,
      '',
      `<!-- swarm:worker ${this.identity.id} -->`,
      // A task drafted from an issue (issue-tasks.mjs) closes that issue when its fix merges.
      ...(sourceIssueOf(task, this.repo) ? ['', `Closes ${sourceIssueOf(task, this.repo)}`] : []),
    ].join('\n');
    const pr = await this.api('POST', `${this.repoPath}/pulls`, { title: `[swarm] ${task.ref}: ${task.title}`, head: `${owner}:${branch}`, base: this.mirror.branch, body });
    return { id: pr.number, where: pr.html_url };
  }

  /**
   * Open a task drafted from an issue as a pull request. Its title is not a submission's, so no
   * worker reviews or merges it: it waits for a maintainer, like any change to task files.
   */
  async proposeTask({ workDir, branch, issue, task }) {
    const { remote, owner } = await this.#pushRemote(workDir);
    await pushDraftBranch(workDir, remote, branch);
    const body = [
      `Swarm drafted this task from #${issue.number} because the queue was empty. Nothing has been fixed yet.`,
      '',
      `- Task \`${task.ref}\`: **${task.title}**`,
      `- Its check (\`${task.verify.map((v) => v.run).join('`, `')}\`) fails on the current code, as it should before a fix.`,
      '',
      'Merging releases the task to volunteers. From then on the task and its check are protected, so the agent that fixes it cannot change what it is judged by. Edit or close this pull request if the task is wrong.',
      '',
      `Refs #${issue.number}`,
      '',
      `<!-- swarm:worker ${this.identity.id} -->`,
    ].join('\n');
    const pr = await this.api('POST', `${this.repoPath}/pulls`, { title: `Swarm task for #${issue.number}: ${task.title}`, head: `${owner}:${branch}`, base: this.mirror.branch, body });
    return { id: pr.number, where: pr.html_url };
  }

  /** Open pull requests that are not Swarm submissions, such as a release, for a maintainer to see. */
  async otherPullRequests() {
    const list = await this.api('GET', `${this.repoPath}/pulls?state=open&per_page=100&sort=created&direction=asc`);
    return list.filter((pr) => !TITLE.test(pr.title)).map((pr) => ({ number: pr.number, title: pr.title, url: pr.html_url }));
  }

  async submissions() {
    return (await this.#openPrs()).map((pr) => ({ id: pr.number, taskRef: pr.taskRef, worker: pr.worker, head: pr.headRefOid, url: pr.url, branch: pr.headRefName, sameRepo: pr.sameRepo, mine: pr.worker === this.identity?.id }));
  }

  async fetchSubmission(sub) {
    await git(this.mirror.dir, ['fetch', '--quiet', 'origin', `pull/${sub.id}/head`]);
    return (await git(this.mirror.dir, ['rev-parse', 'FETCH_HEAD'])).trim();
  }

  async postReview(sub, review) {
    const icon = review.verdict === 'approve' ? '✅' : '❌';
    const body = [
      REVIEW_MARK,
      `${icon} **Swarm review: ${review.verdict}** by worker \`${review.signer.id}\` using \`${review.agent.runner}\` / \`${review.agent.model}\``,
      ...(review.rubric ? ['', rubricLine(review.rubric)] : []),
      '',
      review.notes,
      '',
      REVIEW_SECTION,
      '',
      '```json',
      JSON.stringify(review, null, 2),
      '```',
      '</details>',
    ].join('\n');
    await this.api('POST', `${this.repoPath}/issues/${sub.id}/comments`, { body });
    return { where: sub.url };
  }

  /** Signed reviews posted on a submission. `trustedOnly` keeps those posted by someone with push access. */
  async reviews(sub, { trustedOnly = false } = {}) {
    // Every page: one page would let a long thread hide the review that says no.
    const comments = await this.#pages(`${this.repoPath}/issues/${sub.id}/comments?per_page=100`);
    const docs = [];
    for (const c of comments) {
      if ((trustedOnly && !isTrusted(c)) || c.created_at !== c.updated_at) continue;
      const doc = reviewDocument(c.body);
      if (doc) docs.push(doc);
    }
    return docs;
  }

  // Read only GitHub's current revision. Never infer a merge or a passing
  // GitHub check from a signed worker review, a local test, or a CLI exit code.
  async pullState(number, expectedHead) {
    const pr = await this.api('GET', `${this.repoPath}/pulls/${number}`);
    const sha = pr.head?.sha;
    if (!sha || (expectedHead && sha !== expectedHead)) return { reason: 'The pull request changed. It needs a fresh review.', waiting: true };
    if (pr.merged === true) return { merged: true, reason: 'Merged' };
    if (pr.state !== 'open') return { closed: true, reason: 'Closed without merging.' };
    if (pr.draft) return { reason: 'Draft pull request.', waiting: true };
    if (pr.mergeable_state === 'dirty') return { reason: 'Conflicts with the base branch.' };
    const url = `${this.repoPath}/commits/${sha}`;
    const [checks, statuses] = await Promise.all([
      this.api('GET', url + '/check-runs?filter=latest&per_page=100').catch(() => null),
      this.api('GET', url + '/status').catch(() => null),
    ]);
    const verify = checks?.check_runs?.find(c => c.name === 'verify');
    const review = statuses?.statuses?.find(s => s.context === 'swarm-review');
    if (verify?.status === 'completed' && !['success', 'skipped', 'neutral'].includes(verify.conclusion)) return { reason: 'GitHub verification did not pass.' };
    if (['failure', 'error'].includes(review?.state)) return { reason: 'The GitHub review check did not pass.' };
    if (verify && verify.status !== 'completed') return { reason: 'GitHub verification is pending.', waiting: true };
    if (review?.state === 'pending') return { reason: 'Waiting for the GitHub review check.', waiting: true };
    if (pr.mergeable_state === 'behind') return { reason: 'The branch is behind the base branch.', waiting: true };
    if (pr.mergeable_state === 'blocked') return { reason: 'GitHub branch requirements are still pending.', waiting: true };
    return { reason: verify?.conclusion === 'success' ? 'GitHub verification passed. Awaiting merge.' : 'Pull request open. Merge status unknown.' };
  }

  async merge(sub) {
    // Pin the write to the revision we verified, even if a push races this call.
    if (!sub.head) throw new Error('Missing verified pull request revision.');
    let result;
    try {
      result = await this.api('PUT', `${this.repoPath}/pulls/${sub.id}/merge`, { merge_method: 'merge', sha: sub.head });
    } catch (err) {
      if (/HTTP 409/.test(err.message)) return { merged: false, waiting: true, reason: 'The pull request changed. It needs a fresh review.' };
      if (/HTTP 40[13]|not signed in|login has expired/.test(err.message)) return { merged: false, reason: 'GitHub denied merge access.' };
    }
    if (result?.merged !== true) {
      // A response can be lost after the merge. Reconcile without retrying
      // the write or deleting a branch that may have changed in the meantime.
      const state = await this.pullState(sub.id, sub.head).catch(() => ({ reason: 'Could not confirm the merge with GitHub.' }));
      return state.merged ? { merged: true, where: sub.url } : { merged: false, ...state };
    }
    await this.#dropBranch(sub);
    return { merged: true, where: sub.url };
  }

  /** Leave no branch behind when the submission was pushed to this repository rather than a fork. */
  async #dropBranch(sub) {
    if (sub.sameRepo && sub.branch?.startsWith('swarm/')) {
      await run('gh', ['api', '-X', 'DELETE', `${this.repoPath}/git/refs/heads/${sub.branch}`]);
    }
  }

  /**
   * Close a submission that was rejected in review, so its task is offered again, and note the
   * rejection in the task's log. Needs push access; returns null without it. The note is written
   * first and counted once per work commit, so a pass that dies half way can simply run again.
   * `worker` and `work` are the submitter and the work commit, as the signed receipt has them.
   * Returns how many submissions for the task have been rejected since it was last reopened.
   */
  async withdraw(sub, { worker = sub.worker, work = sub.head, reason } = {}) {
    if (!(await this.canPush())) return null;
    const issue = (await this.#taskIssues()).get(sub.taskRef);
    let rejections = 0;
    if (issue) {
      const fields = { task: sub.taskRef, work, submission: sub.id, worker, ...(typeof reason === 'string' && reason.trim() ? { reason: reason.trim().slice(0, REASON_MAX) } : {}) };
      await this.#comment(issue, 'reject', fields, `Submission #${sub.id} from worker \`${worker}\` was rejected in review and closed. The task is open for another attempt.`);
      rejections = resolveClaims(await this.#log(issue.number), { taskRef: sub.taskRef, ttlMinutes: 0 }).rejections;
    }
    const where = issue ? ` The task is open for another attempt (task log: #${issue.number}).` : '';
    await this.api('POST', `${this.repoPath}/issues/${sub.id}/comments`, { body: `Closed by Swarm: a reviewer rejected this change, so it cannot be merged.${where}` });
    await this.api('PATCH', `${this.repoPath}/pulls/${sub.id}`, { state: 'closed' });
    await this.#dropBranch(sub);
    return { where: sub.url, rejections };
  }

  /**
   * Whether GitHub says the submission no longer merges into the base branch. A signed submission
   * cannot be rebased (its receipt covers the work commit), so it can only be closed and redone.
   * Still being computed (`mergeable: null`) counts as no: a later pass sees the answer.
   */
  async conflicts(sub) {
    const pr = await this.api('GET', `${this.repoPath}/pulls/${sub.id}`);
    // `dirty` is GitHub's state for merge conflicts; `false` alone is not documented to mean only that.
    return pr.state === 'open' && pr.mergeable === false && pr.mergeable_state === 'dirty' && pr.head?.sha === sub.head;
  }

  /**
   * Close a submission that conflicts with the base branch, so its task is offered again. Not a
   * rejection: nothing is written to the task's log and it does not count toward parking the task.
   * Closing ends the submitter's claim (see #resolve). Needs push access; returns null without it,
   * and false when the submission changed or stopped conflicting since it was checked.
   */
  async retire(sub) {
    if (!(await this.canPush())) return null;
    // Read again just before closing: a push since the last check must not be closed unseen.
    if (!(await this.conflicts(sub))) return false;
    // Close first, so a pass that fails half way does not post the note again next time.
    await this.api('PATCH', `${this.repoPath}/pulls/${sub.id}`, { state: 'closed' });
    await this.api('POST', `${this.repoPath}/issues/${sub.id}/comments`, { body: `Closed by Swarm: this change conflicts with \`${this.mirror.branch}\`, and a signed submission cannot be rebased. This is not a rejection. Unless the task is already done, it is open for another attempt on the current code.` });
    await this.#dropBranch(sub);
    return { where: sub.url };
  }

  /** Maintainers: offer a parked task to workers again. The count of rejections starts over. */
  async reopen(task) {
    if (!(await this.canPush())) throw new Error(`Reopening a task needs push access to ${this.repo}.`);
    const issue = (await this.#taskIssues()).get(task.ref);
    if (!issue) throw new Error(`${task.ref} has no open log issue. Run \`swarm sync\` first.`);
    await this.#comment(issue, 'reopen', { task: task.ref }, 'Reopened by a maintainer. Earlier rejections no longer count against this task.');
  }

  // Check recent closures directly. For a large history use one scoped search
  // instead of paging through thousands of closed pull requests. An incomplete
  // answer defers the optional guide without blocking ordinary task logs.
  async #closedGuide() {
    const recent = await this.api('GET', this.repoPath + '/issues?state=closed&per_page=100&sort=updated&direction=desc');
    const closed = row => trustedGuide(row) && row.body.includes(guideMarker);
    if (recent.some(closed)) return true;
    if (recent.length < 100) return false;
    const query = encodeURIComponent(`repo:${this.repo} is:issue is:closed in:body "swarm-protocol"`);
    const result = await this.api('GET', `search/issues?q=${query}&per_page=100`);
    if (result?.incomplete_results !== false || !Array.isArray(result.items) ||
        result.items.length !== result.total_count) return null;
    return result.items.some(closed);
  }

  /**
   * Maintainers: open an issue for every ready task that has none, close issues of finished
   * tasks. `done` is a Map of project id -> Set of finished task ids.
   */
  async sync(projects, done, { publishGuide = false } = {}) {
    const issues = await this.#taskIssues();
    const result = { opened: [], closed: [] };
    const ready = projects.flatMap(p => p.tasks.filter(t => t.status === 'ready' && !done.get(p.id)?.has(t.id) && !waitsOn(t, done.get(p.id))).map(t => [p, t]));
    if (publishGuide && ready.length && !this.guidePublished && !await hasProtocolReference(this.mirror)) {
      // Validate every target before creating a repository-wide issue.
      for (const [project, task] of ready) {
        if (task.ref !== project.id + '/' + task.id) throw new Error('Invalid task reference for the log.');
        previewCommand(validateRepo(this.repo), task.ref);
      }
      const ownWorkflow = process.env.GITHUB_ACTIONS === 'true' && process.env.GITHUB_REPOSITORY === this.repo;
      if (ownWorkflow || await this.canPush()) {
        const closed = await this.#closedGuide().catch(() => null);
        if (closed === null) result.guideDeferred = true;
        if (closed === false) {
          const guide = await this.api('POST', this.repoPath + '/issues', { title: guideTitle, body: guideBody });
          result.guide = guide.html_url;
        }
      }
    }
    for (const project of projects) {
      for (const task of project.tasks) {
        const issue = issues.get(task.ref);
        const finished = done.get(project.id)?.has(task.id);
        if (!issue && !finished && task.status === 'ready' && !waitsOn(task, done.get(project.id))) {
          if (task.ref !== project.id + '/' + task.id) throw new Error('Invalid task reference for the log.');
          const preview = previewCommand(validateRepo(this.repo), task.ref);
          const body = [
            `**${task.title}**  ·  project \`${project.id}\`  ·  size ${task.size}`,
            '',
            startHere,
            '',
            `This issue is the log for a Swarm task. The task itself is the file [\`${task.file}\`](../blob/${this.mirror.branch}/${task.file}); agents work from that file, never from this issue or its comments.`,
            '',
            'Preview this task and its checks without spending quota or making a claim.',
            '',
            '```',
            preview,
            '```',
            '',
            'To start, run the separate command printed by the preview. Starting uses your Claude or Codex quota and may open a public pull request under your GitHub account after verification.',
            '',
            'Claims and releases appear below as signed comments.',
          ].join('\n');
          const created = await this.api('POST', `${this.repoPath}/issues`, { title: `[swarm] ${task.ref}: ${task.title}`, body });
          result.opened.push({ ref: task.ref, url: created.html_url });
        } else if (issue && finished) {
          const body = task.status === 'blocked' && task.deliveredBy === 'maintainer'
            ? 'Done: a maintainer completed this task.'
            : 'Done: a verified submission for this task was merged.';
          await this.api('POST', `${this.repoPath}/issues/${issue.number}/comments`, { body });
          await this.api('PATCH', `${this.repoPath}/issues/${issue.number}`, { state: 'closed' });
          result.closed.push({ ref: task.ref, url: issue.url });
        }
      }
    }
    return result;
  }
}

/**
 * The PR body's cost. An estimate reads "~$" so the site's `API-equivalent cost $N` parser
 * leaves it out of the measured pace.
 */
export function costText(usage) {
  if (!Number.isFinite(usage?.costUsd)) return 'cost unmetered';
  const usd = usage.costUsd.toFixed(2);
  return usage?.costEstimated ? `API-equivalent cost ~$${usd} (estimated)` : `API-equivalent cost $${usd}`;
}
