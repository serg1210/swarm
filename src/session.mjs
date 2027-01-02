import { noteFailure, PARK_REASON } from './retry-budget.mjs';
// Connector sessions: the "bring your own agent" path.
//
// When Swarm is installed as an MCP connector, the host agent (Claude in Cowork, Hermes, Codex,
// anything that speaks MCP) can do the task itself instead of Swarm starting a CLI. The host
// gets no path on disk to wander around in. It gets a session, and file tools that reach only
// that session's fresh clone and only the paths the task allows. Swarm still does the claiming,
// the policy check, the sandboxed verification, the signing and the pull request.
//
// A session is a JSON file under ~/.swarm/sessions, so it survives a restart of the connector.
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { hostJournal } from './presence.mjs';
import path from 'node:path';
import { SWARM_HOME, SWARM_ROOT, LANE_NAME, ensureDir, readJson, writeJson, run, matchesAny, removeTree } from './util.mjs';
import { agentRole, findTask, protectedGlobs, verifySteps } from './project.mjs';
import { git, diffSummary, checkPolicy, runVerify, describeFailure, practiceReport } from './verify.mjs';
import { withPractices } from './practices.mjs';
import { pickSandbox } from './sandbox.mjs';
import { makeWorkDir } from './repo.mjs';
import { openRepo } from './open.mjs';
import { requiredQuorum, reviewableLines } from './quorum.mjs';
import { buildPrompt, openTasks, atClaimQuota, sealWork, record, branchMoved, progressReporter } from './worker.mjs';
import { payload, next } from './dispatch.mjs';
import { hold, flushOutbox } from './outbox.mjs';
import { ClaimLostError } from './board/claim-error.mjs';
import { buildReport } from './report.mjs';
import { holdTask, bindHold, dropHold } from './lanes.mjs';

export const MAX_FINISH_ATTEMPTS = 3;
const MAX_READ_BYTES = 256 * 1024;
const MAX_WRITE_BYTES = 1024 * 1024;

const dir = () => path.join(SWARM_HOME, 'sessions');
const fileOf = (id) => path.join(dir(), `${id}.json`);

export function loadSession(id) {
  if (!/^[a-z0-9-]+$/.test(String(id))) throw new Error('Invalid session id.');
  const s = readJson(fileOf(id), null);
  if (!s) {
    // A session started in a lane lives there: say which, instead of sending the worker to start over.
    const lanes = path.join(SWARM_ROOT, 'lanes');
    const lane = fs.existsSync(lanes) && fs.readdirSync(lanes).find((l) => LANE_NAME.test(l) && fs.existsSync(path.join(lanes, l, 'sessions', `${id}.json`)));
    if (lane) throw new Error(`Session "${id}" belongs to lane ${lane}. Run this command with SWARM_LANE=${lane}.`);
    throw new Error(`No session "${id}". Call swarm_begin first.`);
  }
  return s;
}

const save = (s) => writeJson(fileOf(s.id), s);

export function activeSession() {
  if (!fs.existsSync(dir())) return null;
  for (const f of fs.readdirSync(dir()).filter((x) => x.endsWith('.json'))) {
    const s = readJson(path.join(dir(), f), null);
    if (s?.status === 'active' && new Date(s.expiresAt) > new Date() && fs.existsSync(s.workDir)) return s;
  }
  return null;
}

async function sandboxMode(project) {
  return pickSandbox({ requested: process.env.SWARM_UNSAFE_NO_SANDBOX ? 'none' : process.env.SWARM_SANDBOX_MODE || 'auto', project });
}

function describe(session, project, task, hints, sandbox) {
  const attemptsLeft = MAX_FINISH_ATTEMPTS - session.attempts;
  return {
    session: session.id,
    task: task.ref,
    ...(session.role && { role: session.role }),
    title: task.title,
    repository: session.repoSpec,
    expiresAt: session.expiresAt,
    allowedPaths: task.paths,
    verifySteps: verifySteps(project, task).map((s) => ({ name: s.name, run: s.run })),
    attemptsLeft,
    verifySandbox: sandbox,
    // Shell mode hands out the directory; connector mode never does, its file tools are the only way in.
    ...(session.mode === 'shell' ? { workDir: session.workDir } : {}),
    instructions: buildPrompt({ project, task, hints, mode: session.mode || 'connector', workDir: session.workDir, session: session.id, sandbox, attemptsLeft }),
  };
}

// Keep one ordered writer while the host stays connected. Shell commands
// and restarted hosts recover the comment from the signed GitHub task log.
let current;
// A connector can keep a short editing lease alive. Only explicit work or
// swarm_pulse extends the window. MCP connectivity never does. Verification
// owns its existing timer and shell commands never leave a daemon behind.
export function pauseSessionProgress() {
  current?.pause();
  current = null;
}

export function sessionProgress(session, board, project, task, fresh = false) {
  if (current?.id === session.id) return current.report;
  pauseSessionProgress();
  const runner = String(session.agent?.runner || '').replace(/^(connector|shell):/, '');
  const checks = verifySteps(project, task).map(step => step.name);
  const journal = session.activityId && session.claim?.issue ? hostJournal({
    sessionId: session.activityId, resume: !fresh, repo: board.repo, project: project.id, task: task.ref,
    claimId: session.claim.commentId, provider: runner, role: session.role, checks,
  }) : undefined;
  const send = progressReporter(board, { ...session.claim, resumeProgress: !fresh }, {
    runner, checks, journal, role: session.role,
  });
  let timer;
  const pause = () => {
    if (!timer) return;
    clearInterval(timer);
    timer = undefined;
    journal.record('waiting');
  };
  const report = (kind, fields) => {
    clearInterval(timer);
    timer = undefined;
    send(kind, fields);
    if (kind !== 'writing' || !journal || session.mode !== 'connector') return;
    const until = Math.min(Date.parse(session.expiresAt), Date.now() + 5 * 60_000);
    timer = setInterval(() => {
      if (!(Date.now() < until)) return pause();
      send.heartbeat();
    }, 60_000).unref();
  };
  report.heartbeat = send.heartbeat;
  current = { id: session.id, report, pause };
  return report;
}

/** Claim a task and prepare its clone. One session at a time; an unfinished one is resumed, unless another task was asked for. */
export async function beginSession({ identity, targets, taskRef, agent, model, role, mode = 'connector' }) {
  agentRole(role); // Validate before any claim. A resumed session keeps its original role.
  const existing = activeSession();
  if (existing) {
    if (taskRef && taskRef !== existing.taskRef && taskRef !== existing.taskRef.split('/')[1]) {
      const { id, taskRef: task, expiresAt } = existing;
      const end = existing.mode === 'shell' ? `task finish --session ${id} or task abandon --session ${id}` : 'swarm_finish or swarm_abandon';
      return { session: null, unfinished: { session: id, task, expiresAt }, message: `Task ${taskRef} was not started because session ${id} for task ${task} is still open, and nothing was claimed. End that session first with ${end}.` };
    }
    const { mirror, board } = await openRepo(existing.repoSpec, identity, { at: existing });
    const found = findTask(mirror.projects, existing.taskRef);
    const sandbox = await sandboxMode(found.project);
    sessionProgress(existing, board, found.project, found.task)('writing', { attempt: existing.attempts + 1 });
    return { resumed: true, ...describe(existing, found.project, found.task, undefined, sandbox) };
  }
  // Fail before claiming anything if this machine cannot verify.
  await sandboxMode();
  // Work verified on an earlier run that could not be submitted then goes out first.
  const earlier = await flushOutbox({ identity });
  const sent = earlier.submitted.length ? { earlierWorkSubmitted: earlier.submitted } : {};
  let blocked = null;
  let taken = null; // why this machine keeps the task from this worker, if it does
  for (const target of targets) {
    const { repo, mirror, board } = await openRepo(target.repo, identity);
    // Nobody's quota goes into a task whose result could not be submitted from here. Asked
    // before anything else touches the project, so a dead login gets this answer and no other.
    const access = await board.access({ prepare: true });
    if (!access.ok) {
      blocked = access.reason;
      continue;
    }
    const claims = await board.claims(mirror.projects);
    const open = openTasks(mirror.projects, mirror.dir, claims, { projectId: target.project, taskRef, unpublished: board.unpublished, rejected: board.rejected }).filter((r) => r.state === 'open' && !atClaimQuota(r.project, claims, mirror.dir));
    if (!open.length) continue;
    const pick = open[Math.floor(Math.random() * open.length)];
    const assigned = agentRole(role, pick.task.role);
    const sandbox = await sandboxMode(pick.project);
    // On this machine one worker holds a task, whatever the board says: see holdTask().
    const held = await holdTask({ repo: repo.slug, task: pick.task });
    if (!held.ok) {
      taken = held.reason;
      continue;
    }
    const branch = board.branchFor(pick.task);
    let workDir = null, claim = null;
    try {
      workDir = await makeWorkDir(repo, mirror, { name: `${pick.project.id}-${pick.task.id}`, commit: mirror.base, branch });
      claim = await board.claim({ project: pick.project, task: pick.task, workDir, branch, base: mirror.base });
    } finally {
      if (!claim) dropHold();
    }
    if (!claim) {
      fs.rmSync(workDir, { recursive: true, force: true });
      continue;
    }
    const session = {
      id: `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      status: 'active',
      mode,
      repoSpec: target.repo,
      taskRef: pick.task.ref,
      ...(claim.issue && process.env.SWARM_ACTIVITY_JOURNAL === '1' && { activityId: randomUUID() }),
      base: mirror.base,
      branch: mirror.branch,
      workBranch: branch,
      workDir,
      claim,
      attempts: 0,
      ...(assigned && { role: assigned }),
      agent: { runner: `${mode}:${String(agent || 'unknown').slice(0, 40)}`, model: String(model || 'unknown').slice(0, 80), selfReported: true },
      startedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + pick.project.claimTtlMinutes * 60_000).toISOString(),
    };
    const described = describe(session, pick.project, pick.task, board.hints?.(pick.task.ref), sandbox);
    session.prompt = described.instructions; // hashed into the contribution report
    ensureDir(dir());
    save(session);
    bindHold(session.id); // the hold now lasts as long as the session
    sessionProgress(session, board, pick.project, pick.task, true)('writing', { attempt: 1 });
    return { ...described, ...sent };
  }
  if (blocked) return { session: null, blocked: true, ...sent, message: `${cannotSubmit(blocked)} Nothing was claimed and no quota was spent.` };
  if (taken && taskRef) return { session: null, ...sent, message: `Task ${taskRef} cannot start here: ${taken}. Nothing was claimed.` };
  return { session: null, ...sent, message: taskRef ? `Task ${taskRef} is not open.` : 'No open tasks in the projects you chose right now.' };
}

/** What every caller is told when a session cannot submit: the reason, and to leave it there. */
export const cannotSubmit = (reason) =>
  `Cannot submit from this session: ${reason}. Stop here. Do not do the task another way, do not copy the repository yourself, and do not ask the user to run commands or apply patches: Swarm tries again on its next run.`;

async function reopen(session, identity) {
  const ctx = await openRepo(session.repoSpec, identity, { at: session });
  const found = findTask(ctx.mirror.projects, session.taskRef);
  if (!found) throw new Error(`Task ${session.taskRef} no longer exists at the session's base commit.`);
  return { ...ctx, ...found };
}

async function close(session, ctx, status, { failedStep, result }) {
  session.status = status;
  session.result = result;
  session.endedAt = new Date().toISOString();
  save(session);
  const signal = sessionProgress(session, ctx.board, ctx.project, ctx.task);
  signal(status === 'submitted' ? 'submitted' : status === 'held' ? 'held' : 'released',
    { pr: Number(result?.where?.match(/\/pull\/(\d+)$/)?.[1]) });
  current = null;
  // Held work keeps its claim (it lapses on its own) and its directory: the next run submits it.
  if (status !== 'submitted' && status !== 'held') await ctx.board.release(session.claim, { failedStep }).catch(() => {});
  record({ repo: ctx.repo.slug, task: session.taskRef, status, usage: {}, runner: session.agent.runner, where: result?.where });
  if (status === 'submitted') removeTree(session.workDir);
  return result;
}

/**
 * Check the policy, verify in the sandbox, sign and submit. On failure the session stays open
 * and the caller gets the verifier's output, until the attempts run out.
 * Calling it again after it finished returns the stored outcome instead of repeating the work.
 */
export async function finishSession(id, { identity, summary }) {
  const session = loadSession(id);
  if (session.status !== 'active') return session.result;
  const ctx = await reopen(session, identity);
  const { project, task, mirror, board } = ctx;
  if (new Date(session.expiresAt) < new Date()) {
    return close(session, ctx, 'failed', { result: { ok: false, final: true, problem: 'The claim on this task lapsed before the work was finished. Nothing was submitted.' } });
  }

  const signal = sessionProgress(session, board, project, task);
  const fail = async (failedStep, output, parked = false) => {
    const feedback = payload('fix', { failure: output }).failure ?? '';
    session.state = next(session.state || 'write', 'fail');
    signal('failed', { check: failedStep });
    session.attempts += 1;
    const left = MAX_FINISH_ATTEMPTS - session.attempts;
    if (parked) {
      return close(session, ctx, 'failed', { failedStep, result: { ok:false, final:true, failedStep, parked:true, problem: feedback + '\n\n' + PARK_REASON } });
    }
    if (left <= 0) {
      return close(session, ctx, 'failed', { failedStep, result: { ok: false, final: true, failedStep, problem: `${feedback}\n\nNo attempts left. The task was released and nothing was submitted.` } });
    }
    save(session);
    return { ok: false, final: false, failedStep, attemptsLeft: left, problem: feedback };
  };

  // Swarm makes the only commits. An agent's own commit would be refused at sealing on every try.
  if (await branchMoved(session.workDir, mirror.base, session.workBranch)) {
    return fail('policy', `The clone has commits or a checkout Swarm did not make. Keep the changes and drop the commits by running, in the clone and in this order, \`git reset --soft ${mirror.base}\` then \`git checkout ${session.workBranch}\`, then finish again, or abandon the session.`);
  }
  await git(session.workDir, ['add', '-A']);
  const diff = await diffSummary(session.workDir, mirror.base);
  const problems = checkPolicy(diff, project, task);
  if (problems.length) return fail('policy', `The change breaks the contribution policy:\n${problems.map((p) => `- ${p}`).join('\n')}`);

  const sandbox = await sandboxMode(project);
  const timer = setInterval(() => {
    if (Date.parse(session.expiresAt) > Date.now()) signal.heartbeat();
  }, 60_000).unref();
  let verify;
  try {
    verify = await runVerify(project, task, { workDir: session.workDir, sandbox,
      onStep: step => signal('checking', { check: step.name }) });
  } finally { clearInterval(timer); }
  if (!verify.ok) {
    const step = verify.results.at(-1);
    return fail(step.name, describeFailure(verify), noteFailure(mirror, task, step, id, session.attempts + 1));
  }

  const { findings } = await practiceReport(session.workDir, { base: mirror.base, task });
  const failures = findings.filter(f => f.level === 'fail');
  if (failures.length) return fail('practices', failures.map(f => f.message).join('\n'));

  signal('verified');
  // Shell and connector sessions observe elapsed time only. A numeric zero
  // would tell the public board that usage was measured.
  const usage = { durationMs: Date.now() - new Date(session.startedAt).getTime() };
  // A connector run has no CLI events to read: the model is whatever the agent said at swarm_begin.
  const report = buildReport({ agent: session.agent, events: [], prompt: session.prompt || '', summary });
  const body = withPractices(summary, findings);
  session.state = next(session.state || 'write', 'pass'); // signed only from here, as in the worker loop
  const receipt = await sealWork({ workDir: session.workDir, project, task, base: mirror.base, diff, agent: session.agent, usage, verify, sandbox, attempts: session.attempts + 1, identity, report, summary: body, branch: session.workBranch });
  const done = { task: task.ref, verified: verify.results.map((r) => r.name), filesChanged: diff.files.length, linesChanged: diff.lines, sandbox };
  const submission = { workDir: session.workDir, branch: session.workBranch, claim: session.claim, receipt, summary: body, approvalsNeeded: requiredQuorum(project, diff.files.map((f) => f.file), reviewableLines(diff)) };
  let sub;
  try {
    sub = await board.submit({ ...submission, project, task });
  } catch (err) {
    if (err instanceof ClaimLostError) {
      return close(session, ctx, 'failed', { failedStep: 'claim', result: { ok: false, final: true, problem: err.message } });
    }
    hold({ ...submission, repoSpec: session.repoSpec, taskRef: task.ref, runner: session.agent.runner, usage, error: err });
    return close(session, ctx, 'held', {
      result: { ok: true, final: true, held: true, ...done, note: err?.code === 'SWARM_DIRECT_OVERLAP' ? 'Reconciliation required. Verified work kept without automatic submission.' : 'Verified and signed, but it could not be submitted right now. Swarm kept it and submits it at the start of its next run. There is nothing for you or the user to do: do not push it, copy it or make patches.' },
    });
  }
  return close(session, ctx, 'submitted', { result: { ok: true, final: true, ...done, where: sub.where } });
}

export async function abandonSession(id, { identity, reason }) {
  const session = loadSession(id);
  if (session.status !== 'active') return session.result;
  const ctx = await reopen(session, identity);
  return close(session, ctx, 'abandoned', { failedStep: 'agent', result: { ok: false, final: true, problem: `Abandoned: ${String(reason || 'no reason given').slice(0, 300)}` } });
}

// ---- File tools, confined to the session's clone ----------------------------------------------

function activeById(id) {
  const session = loadSession(id);
  if (session.status !== 'active') throw new Error(`Session ${id} is ${session.status}; start a new one with swarm_begin.`);
  return session;
}

function writing(session, board, project, task) {
  const report = sessionProgress(session, board, project, task);
  report('writing', { attempt: session.attempts + 1 });
  report.heartbeat();
}

// A one-shot shell command has no background timer. Only pulse an explicit,
// still-active session. Never choose a new task or extend a claim here.
export async function pulseSession(id, { identity }) {
  const session = activeById(id);
  if (!(Date.parse(session.expiresAt) > Date.now())) throw new Error('This session has expired.');
  if (!session.claim?.issue) return { github: false };
  const { board, project, task } = await reopen(session, identity);
  writing(session, board, project, task);
  return { github: true };
}

/** Resolve a repository-relative path, refusing anything that leaves the clone or enters .git. */
export function resolveInside(root, rel) {
  if (typeof rel !== 'string' || !rel || rel.includes('\0')) throw new Error('A repository-relative path is required.');
  if (path.isAbsolute(rel)) throw new Error('Use a path relative to the repository root.');
  const clean = path.posix.normalize(rel.replaceAll('\\', '/'));
  if (clean === '..' || clean.startsWith('../')) throw new Error('The path leaves the repository.');
  if (clean.split('/').includes('.git')) throw new Error('.git is not accessible.');
  const realRoot = fs.realpathSync(root);
  // Walk up to the nearest existing ancestor and make sure symlinks did not take us outside.
  let probe = path.join(realRoot, clean);
  while (!fs.existsSync(probe)) probe = path.dirname(probe);
  const real = fs.realpathSync(probe);
  if (real !== realRoot && !real.startsWith(realRoot + path.sep)) throw new Error('The path leaves the repository.');
  return { abs: path.join(realRoot, clean), rel: clean === '.' ? '' : clean };
}

async function writable(session, identity, rel) {
  const { project, task, board } = await reopen(session, identity);
  if (!(Date.parse(session.expiresAt) > Date.now())) throw new Error('This session has expired.');
  if (matchesAny(rel, protectedGlobs(project))) throw new Error(`${rel} is protected and cannot be changed by a contribution.`);
  if (!matchesAny(rel, task.paths)) throw new Error(`${rel} is outside the paths this task may touch (${task.paths.join(', ')}).`);
  writing(session, board, project, task);
}

export async function listFiles(id, prefix = '') {
  const session = activeById(id);
  const { rel } = resolveInside(session.workDir, prefix || '.');
  const out = await git(session.workDir, ['ls-files', '-co', '--exclude-standard', '--', rel || '.']);
  const files = out.split('\n').filter(Boolean);
  return { files: files.slice(0, 2000), truncated: files.length > 2000 };
}

export function readFile(id, rel, { offset = 0, limit = 2000 } = {}) {
  const session = activeById(id);
  const { abs } = resolveInside(session.workDir, rel);
  const st = fs.lstatSync(abs);
  if (!st.isFile()) throw new Error(`${rel} is not a regular file.`);
  const lines = fs.readFileSync(abs, 'utf8').split('\n');
  let text = lines.slice(offset, offset + limit).join('\n');
  const truncated = offset + limit < lines.length || text.length > MAX_READ_BYTES;
  if (text.length > MAX_READ_BYTES) text = text.slice(0, MAX_READ_BYTES);
  return { path: rel, totalLines: lines.length, offset, truncated, text };
}

export async function searchFiles(id, pattern, { prefix = '', regex = false } = {}) {
  const session = activeById(id);
  if (typeof pattern !== 'string' || !pattern) throw new Error('A search pattern is required.');
  const { rel } = resolveInside(session.workDir, prefix || '.');
  const res = await run('git', ['grep', '-n', '-I', '--untracked', regex ? '-E' : '-F', '-e', pattern, '--', rel || '.'], { cwd: session.workDir });
  const matches = res.stdout.split('\n').filter(Boolean);
  return { matches: matches.slice(0, 200).map((m) => m.slice(0, 400)), truncated: matches.length > 200 };
}

export async function writeFile(id, rel, content, { identity }) {
  const session = activeById(id);
  if (typeof content !== 'string') throw new Error('content must be a string.');
  if (Buffer.byteLength(content) > MAX_WRITE_BYTES) throw new Error('File too large (limit 1 MB).');
  const { abs, rel: clean } = resolveInside(session.workDir, rel);
  await writable(session, identity, clean);
  if (fs.existsSync(abs) && !fs.lstatSync(abs).isFile()) throw new Error(`${rel} exists and is not a regular file.`);
  ensureDir(path.dirname(abs));
  resolveInside(session.workDir, clean); // re-check now that parent directories exist
  fs.writeFileSync(abs, content);
  return { path: clean, bytes: Buffer.byteLength(content) };
}

export async function editFile(id, rel, oldText, newText, { identity, replaceAll = false }) {
  const session = activeById(id);
  const { abs, rel: clean } = resolveInside(session.workDir, rel);
  await writable(session, identity, clean);
  if (!fs.existsSync(abs) || !fs.lstatSync(abs).isFile()) throw new Error(`${rel} does not exist. Use swarm_write to create it.`);
  if (typeof oldText !== 'string' || !oldText) throw new Error('old_text must be a non-empty string.');
  const text = fs.readFileSync(abs, 'utf8');
  const count = text.split(oldText).length - 1;
  if (count === 0) throw new Error('old_text was not found in the file. Read the file again and copy the text exactly.');
  if (count > 1 && !replaceAll) throw new Error(`old_text appears ${count} times. Include more surrounding text, or set replace_all.`);
  const next = replaceAll ? text.split(oldText).join(newText) : text.replace(oldText, () => newText);
  if (Buffer.byteLength(next) > MAX_WRITE_BYTES) throw new Error('File too large (limit 1 MB).');
  fs.writeFileSync(abs, next);
  return { path: clean, replacements: replaceAll ? count : 1 };
}

export async function deleteFile(id, rel, { identity }) {
  const session = activeById(id);
  const { abs, rel: clean } = resolveInside(session.workDir, rel);
  await writable(session, identity, clean);
  if (!fs.existsSync(abs) || !fs.lstatSync(abs).isFile()) throw new Error(`${rel} is not a file.`);
  fs.rmSync(abs);
  return { path: clean, deleted: true };
}
