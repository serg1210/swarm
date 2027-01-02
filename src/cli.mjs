import fs from 'node:fs';
import os from 'node:os';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SWARM_ROOT, SWARM_LANE, readJson, writeJson, run, which, log, step, ok, warn, fail, c, fmtUsd, fmtDuration, setLogSink, setProgressSink } from './util.mjs';
import { createIdentity, loadIdentity, exportIdentity } from './identity.mjs';
import { loadProjects, findTask, completedTasks, waitsOn } from './project.mjs';
import { resolveRepo, syncMirror, loadProjectsAt } from './repo.mjs';
import { pickSandbox, runSandboxed } from './sandbox.mjs';
import { getRunner, runnerLogins, splitLogins, loginChecks, signInHint, agentNames, guidedNames } from './runners/index.mjs';
import { GitBoard } from './board/git.mjs';
import { GitHubBoard } from './board/github.mjs';
import { projectSnapshot, projectView } from './project-view.mjs';
import { projectHtml } from './project-app.mjs';
import { runResult, plainLine, sessionCounts, countOutcome } from './run-result.mjs';
import { workOn, openTasks, atClaimQuota, claimRoom, record } from './worker.mjs';
import { planLanes, unfinishedLanes, DEFAULT_LANES, MAX_LANES, MAX_WAITING } from './lanes.mjs';

/** The lanes that still hold a session, each marked when its task is in another repository than `repo`. */
const busyLanes = (repo) => unfinishedLanes().map((r) => ({ ...r, elsewhere: resolveRepo(r.repo).slug !== repo.slug }));
import { validateFirst, firstPreview, renderFirst } from './first.mjs';
import { readiness, renderReadiness } from './readiness.mjs';
import { importIssue } from './import-issue.mjs';
import { draftHeld } from './draft-holds.mjs';
import { proposeIssueTask, proposeFinding, refillQueue, probeRoom, probeHeld, stepHeld, rankIssues, canDraft, draftSlotAvailable } from './issue-tasks.mjs';
import { nextStepPrompt } from './next-step.mjs';
import { supply, sourceIssues } from './refill-queue.mjs';
import { buildCatalog } from './publish-catalog.mjs';
import { catalogEntries, currentRepository, registryProjects, validTask } from './catalog-entries.mjs';
import { pairTask, pairDevice } from './connect.mjs';
import { pilotPlan, pilotScore, renderPilot } from './pilot.mjs';
import { pickTask, checkTier, fitsTier } from './pick.mjs';
import { BOOST_MIN_USD, nextRunBudget, splitRun, waveShares, boostTargets, medianUnitCost, parseBoostAmount } from './boost.mjs';
import { reviewSubmission, alreadyReviewed } from './review.mjs';
import { mergeIfReady, needsNoReview, withdrawIfRejected } from './merge.mjs';
import { recheck } from './recover.mjs';
import { ownerMayApprove } from './quorum.mjs';
import { reviewStatus } from './review-status.mjs';
import { checkSubmission, readLedger } from './receipt.mjs';
import { resolveSpec } from './practices.mjs';
import { git, runVerify, describeFailure, practiceReport } from './verify.mjs';
import { leaderboard, renderLeaderboard, receiptImpact, personalLedgerNote } from './ledger.mjs';
import { ledgerMarkdown } from './ledger-markdown.mjs';
import { filterReceipts } from './ledger-filter.mjs';
import { badgeSvg } from './badge.mjs';
import { dailyDigest } from './digest.mjs';
import { receiptSamples, tokensBySize, dailyTokens, versionEffort, effortHours } from './effort.mjs';
import { deliveryState, changedContract } from './delivery.mjs';
import { promisesKept } from './promise.mjs';
import { milestoneNotes } from './release.mjs';
import { lintRepo, overlapWarnings, agentOverlapWarnings, lapsedRuleWarnings, unplannedTaskWarnings } from './lint.mjs';
import { taskTemplate } from './task-template.mjs';
import { readHistory, summarizeHistory, dayLine } from './history.mjs';
import { buildBriefing } from './briefing.mjs';
import { deliveredNotices } from './ship-notice.mjs';
import { readSponsorCandidate, sponsorWork, startSponsorWork } from './sponsor-work.mjs';
import { previewSponsor } from './sponsor-preview.mjs';
import { previewAdoption, renderAdoption, repository } from './adopt.mjs';
import { adoptionKit, setupPull, openSetupPull, requireChecks } from './adopt-kit.mjs';
import { roadmap, milestoneLine, versionFocus } from './milestones.mjs';
import { backtest, pullTimes, receiptHistory } from './forecast.mjs';
import { hallOfFame } from './fame.mjs';
import { skillUpdate } from './update.mjs';
import { buildStats, renderStats, statsHtml } from './stats.mjs';
import { modelScorecard, renderScorecard } from './scorecard.mjs';
import { paceAllowance } from './pacing.mjs';
import { openRepo } from './open.mjs';
import { flushOutbox, held } from './outbox.mjs';
import { presence } from './presence.mjs';
import { scheduleSnippet } from './schedule.mjs';
import { readLastRun, writeLastRun } from './last-run.mjs';

const PKG = readJson(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'package.json'));
const BOOLEANS = new Set(['dry-run', 'json', 'force', 'unsafe-no-sandbox', 'help', 'include-mine', 'no-verify', 'all', 'remove', 'no-quota', 'markdown', 'no-pace', 'unlimited', 'models', 'backtest', 'ask-agent', 'open-pr', 'require-checks', 'today']);

const HELP = `${c.bold('swarm')} ${PKG.version}: put spare Claude Code / Codex / Hermes / OpenCode quota to work on verified open-source tasks

${c.bold('Volunteer')}
  swarm supply [--json]
  swarm connect --runner ${guidedNames.join('|')}      pair this computer with the project page: any open task then starts with one click
  swarm connect --repo owner/name --task project/task --runner <name>   pair for one task only
  swarm first [--repo <repo>] [--project <id>] [--task <project/task>] [--runner <name>] [--json]
                                                 preview one open task without using quota
  swarm init [--handle <name>] [--repo <repo>]   create your local identity
  swarm doctor [--json]                          check tools, login, sandbox and that a finished task can be submitted
  swarm quota                                    show your current rate-limit windows
  swarm brief [--json]                           quota left, what the next run will do, and other projects you could choose
  swarm projects                                 list projects that opted in to Swarm
  swarm choose <repo>[#project]                  pick a project to donate to (--remove to drop it)
  swarm sponsor-work start --plan <json-file>    approve scoped local work and check the pinned base
  swarm sponsor-work read|finish|abandon|patch --session <id>   finish requires --changes <json-file>
  swarm sponsor <owner/name> [--dry-run] [--json]  preview issues or save a signed local snapshot
  swarm tasks [--repo <repo>]                    list tasks and their state
  swarm lanes [--width n] [--json]               plan a parallel run: open tasks that share no file, one per lane
                                                 (${DEFAULT_LANES} by default, ${MAX_LANES} at most); claims and starts nothing
  swarm run [--task <project/task>] [--json] [options]    review waiting work (all of it if you maintain the repo), then do a task
  swarm boost --usd <n> | --unlimited [--task|--milestone|--feature|--project] [--lanes n]
                                                 spend $${BOOST_MIN_USD.toFixed(2)} to $500 now, on top of leftovers.
                                                 Small amounts allow fewer attempts.
                                                 --unlimited runs until your plan stops it
                                                 --lanes n works on up to n tasks side by side (${MAX_LANES} at most),
                                                 on tasks that share no file, all under the one amount
                                                 --json prints one result on stdout, and the log on stderr
  swarm review [--task <project/task>]           independently verify someone else's submission
  swarm history [--json]                         show what you have donated so far
  swarm history --today                          one line: what your runs did in the last 24 hours, or what blocked them
  swarm forecast --backtest [--project <id>] [--json]   check past milestone estimates against receipts
  swarm project [--repo owner/name] [--project id] [--task project/task] [--html file]   explore project progress
  swarm stats [--json] [--html <file>]           progress bars, milestones, your rank and this week's work
  swarm stats --models                           scorecard per author model: merge rate, cost per merge, review scores
  swarm schedule [--hours n] [--max-tasks n]     print an hourly timer (launchd or cron) that donates only
                                                 quota about to expire; installs nothing itself
  swarm mcp                                    run as an MCP connector (Claude Code, Cowork, Codex, Hermes)

${c.bold('For an agent that does the task itself')} (cloud sessions, any host with a shell; prints JSON)
  swarm task begin [--task <project/task>] [--agent <name>]   claim a task, get a clone and instructions
  swarm task pulse --session <id>                           refresh writing progress while active
  swarm task finish --session <id> --summary <text>            verify, sign, open the pull request
  swarm presence start|watch [--agent ${agentNames.join('|')}|other]      publicly check in on serg1210/swarm#120
  swarm presence pulse|stop --session <number>                 refresh or end your check-in
  swarm task abandon --session <id> [--reason <text>]          give the task back
  SWARM_LANE=<lane> swarm task begin --task <project/task>     one of several workers side by side: each lane from
                                                 swarm lanes keeps its own session and clone, and only writes.
                                                 A lane is given its task, and takes none that shares a file
                                                 with another lane's

${c.bold('Maintainer')}
  swarm verify [--project <id>] [--task <id>]    run a project's verify steps on the current checkout
  swarm adopt <owner/name|https://github.com/owner/name> [--json]
                                                 preview issues and checks before setting up a public project
  swarm adopt <repo> --open-pr                   open a draft setup pull request in your repository:
                                                 the project file, the pinned checks, draft tasks and a checklist
  swarm adopt <repo> --require-checks            after merging it: require verify and swarm-review on the default branch
  swarm adopt <repo> --plan FILE --json          print proposed setup files and a PR checklist
  swarm readiness --project <id> [--reviewers <count>] [--json]   check a local project before listing
  swarm pilot [--repo <repo>] [--project <id>] [--json]   prepare up to five distinct task previews
  swarm pilot --reports <file> [--json]         score operator-confirmed pilot results locally
  swarm lint                                     check .swarm/projects manifests and task files,
                                                 and warn about tasks that look done or duplicated
  swarm lint --ask-agent [--task <project/task>] [--runner <name>] [--budget-usd <n>] [--max-tasks <n>]
                                                 also ask a read-only agent per ready task, at most 10
                                                 by default (spends quota)
  swarm import-issue <github-issue-url> --project <id> [--save-draft]   preview or save a draft
  swarm new-task --title <text> [--size S|M|L] [--scope must|cut] [--paths a,b] [--verify "<command>"]
                 [--outcome <text>] [--feature <text>]
                                                 print a task file skeleton (writes nothing)
  swarm sync                                     publish missing protocol guidance and sync task issues
  swarm maintain                                 for an agent on a schedule: re-test, review and merge open submissions,
                                                 and close rejected or conflicting ones so their tasks open again
  swarm reopen <project/task>                    offer a task again after too many rejected submissions parked it
  swarm recover [--head <commit>] [--cwd <dir>]  after a merge: run the checks again, and if the merged task broke them
                                                 print how to give it back (exit code 3)
  swarm merge <submission>                       re-verify, check review quorum, merge
  swarm ledger [--json|--markdown]               leaderboard from merged receipts
               [--since <date>] [--until <date>] only receipts in [since, until), e.g. 2026-11-01
  swarm badge [--out <file>]                     README badge (SVG) with the verified task and worker counts
  swarm release-notes <project> <milestone>      print Markdown notes, marked draft until verified available
  swarm digest [--out <file>]                    Markdown digest of the last 24 hours: merges, versions, who
  swarm practices --base <sha> [--head <sha>] [--json]   check a signed submission against npm
  swarm ci --base <sha> [--registry public|off]  verify a PR, optionally checking public npm metadata
  swarm review-status targets | <pr number>      publish the swarm-review status from a default-branch checkout (CI)

${c.bold('Options for run / review')}
  --repo <owner/name | url | path>   project repository (default: the projects you chose, else ${PKG.swarm.defaultRepo})
  --project <id>                     only tasks from this project
  --runner <name>                    agent CLI: ${agentNames.join(', ')} or mock (default: the first one installed and signed in)
  --model <name>                     model passed to the agent CLI
  --tier <small|standard|frontier>   how capable your model is, for run and boost: small gets size S tasks and
                                     skips the review a run does first, standard gets S and M, frontier
                                     prefers the large ones (default: any task)
  --max-tasks <n>                    stop after n tasks (default 1)
  --budget-usd <n>                   API-equivalent spend cap per agent run (default 3)
  --attempts <n>                     agent attempts per task, with verifier feedback (default 2)
  --timeout-minutes <n>              wall-clock cap per agent run (default 30)
  --reserve <0..1>                   share of your weekly quota never touched (default 0.2)
  --no-pace                          use only the flat reserve, not the projection of your own use
  --only-if-expiring <hours>         run only if your weekly window resets within this many hours
  --sandbox <auto|seatbelt|bwrap|docker>
  --dry-run                          do everything locally, push nothing
  --force                            skip the quota check and the sign-in check of a runner you named
`;

export function parseArgs(argv) {
  const out = { _: [] };
  let boostError;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) {
      out._.push(a);
      continue;
    }
    const [key, inline] = a.slice(2).split(/=(.*)/s);
    if (out._[0] === 'adopt' && (key in out || (['json', 'open-pr', 'require-checks'].includes(key) && inline !== undefined))) {
      throw new Error('Specify each adopt option once and use --json, --open-pr and --require-checks without a value.');
    }
    if (out._[0] === 'import-issue' && key === 'save-draft') {
      if (inline !== undefined || Object.hasOwn(out, key)) throw new Error('Use --save-draft once without a value.');
      out[key] = true;
      continue;
    }
    if (out._[0] === 'first' && Object.hasOwn(out, key)) throw new Error('Duplicate option --' + key);
    // Boolean switches normally ignore their value. Discarding "false" here would
    // turn an explicit opt-out into permission to spend without a dollar limit.
    if (key === 'unlimited' && inline !== undefined && inline !== 'true') {
      boostError = 'Use --unlimited or --unlimited=true for a boost with no dollar limit.';
    }
    if (['usd', 'unlimited', 'budget-usd', 'attempts', 'lanes'].includes(key) && Object.hasOwn(out, key)) {
      boostError = `Specify --${key} only once.`;
    }
    // Two widths are two plans: the last one given must not win without a word.
    if (key === 'width' && Object.hasOwn(out, key)) throw new Error('Specify --width only once.');
    if (BOOLEANS.has(key)) out[key] = true;
    else if (inline !== undefined) out[key] = inline;
    else if (i + 1 < argv.length) out[key] = argv[++i];
    else throw new Error(`--${key} needs a value`);
  }
  if (out._[0] === 'boost' && boostError) throw new RangeError(boostError);
  return out;
}

export function checkBoostBudget(value) {
  if (!Number.isFinite(value) || value < BOOST_MIN_USD) throw new RangeError(`--budget-usd must be at least $${BOOST_MIN_USD.toFixed(2)} for a boost.`);
  return value;
}

/** A handle that is already public: the GitHub login when gh is logged in, else "anon". */
export async function defaultHandle() {
  if (/^[A-Za-z0-9-]{1,39}$/.test(process.env.SWARM_HANDLE || '')) return process.env.SWARM_HANDLE;
  const res = await run('gh', ['api', 'user', '-q', '.login']).catch(() => ({ code: 1, stdout: '' }));
  const login = res.code === 0 ? res.stdout.trim() : '';
  return /^[A-Za-z0-9-]{1,39}$/.test(login) ? login : 'anon';
}

// The chosen projects and settings are the worker's, whichever lane reads them.
const configFile = () => path.join(SWARM_ROOT, 'config.json');
export const loadConfig = () => readJson(configFile(), {});
export const saveConfig = (config) => writeJson(configFile(), config);

function needIdentity() {
  const id = loadIdentity();
  if (!id) throw new Error('No identity yet. Run `swarm init` first.');
  return id;
}

/**
 * The projects this volunteer donates to, as [{ repo, project }]. An explicit --repo wins;
 * otherwise the list built with `swarm choose`; otherwise the default repository.
 */
export function targets(args, config) {
  if (args.repo || process.env.SWARM_REPO) return [{ repo: args.repo || process.env.SWARM_REPO, project: args.project }];
  const chosen = (config.chosen || []).map((c) => {
    const [repo, project] = c.split('#');
    return { repo, project: args.project || project };
  });
  return chosen.length ? chosen : [{ repo: config.repo || PKG.swarm.defaultRepo, project: args.project }];
}

async function context(args, { needsIdentity = true, repoSpec } = {}) {
  const config = loadConfig();
  // First use on a machine makes the key; nobody should need a separate init step to donate.
  const identity = needsIdentity ? loadIdentity() || createIdentity({ handle: await defaultHandle() }) : loadIdentity();
  const repo = resolveRepo(repoSpec || targets(args, config)[0].repo);
  if (repo.kind === 'github' && !(await which('gh'))) throw new Error('GitHub repositories need the `gh` CLI (https://cli.github.com), logged in.');
  step(`Syncing ${repo.github || repo.url}`);
  const mirror = await syncMirror(repo);
  if (!mirror.projects.length) {
    // `swarm adopt` reads GitHub only; any other repository is read from its committed files.
    const next = repo.kind === 'github'
      ? `If you maintain it, \`swarm adopt ${repo.github}\` sets one up. \`swarm projects\` lists the projects that take tasks.`
      : 'Swarm reads the project from committed files, so commit a new project file first.';
    throw new Error(`This repository has no Swarm projects (.swarm/projects/*/project.json). ${next}`);
  }
  const board = repo.kind === 'github' ? new GitHubBoard({ repo: repo.github, mirror, identity }) : new GitBoard({ mirror, identity });
  return { config, identity, repo, mirror, board };
}

async function runOptions(args, config, project, task) {
  const requested = args['unsafe-no-sandbox'] ? 'none' : args.sandbox || config.sandbox || 'auto';
  return {
    sandbox: await pickSandbox({ requested, project }),
    // "modelBySize": { "S": "haiku" } routes small tasks to a cheaper model; reviews pass no task and keep the default.
    model: args.model || (config.modelBySize && Object.hasOwn(config.modelBySize, task?.size ?? '') ? config.modelBySize[task.size] : undefined) || config.model,
    effort: args.effort,
    budgetUsd: Number(args['budget-usd'] ?? config.budgetUsd ?? 3),
    attempts: Number(args.attempts ?? 2),
    timeoutMinutes: Number(args['timeout-minutes'] ?? 30),
    dryRun: Boolean(args['dry-run']),
  };
}

/**
 * While `work` runs, a signal that stops this process stops the lanes it started too: a lane left
 * running would go on spending after the boost was told to stop.
 */
async function stoppingWith(work) {
  const signals = { SIGINT: 130, SIGTERM: 143, SIGHUP: 129 };
  let stopping = false;
  const stop = (signal) => {
    if (stopping) return;
    stopping = true;
    // This process ends after its lanes have: one that outlived it would still hold its turn at
    // the checks, and nobody would be left to collect it.
    const leave = () => process.exit(signals[signal]);
    const ended = () => lanesAtWork.size || leave();
    for (const child of lanesAtWork) {
      child.once('close', ended);
      stopLane(child, signal);
    }
    setTimeout(() => lanesAtWork.forEach((child) => stopLane(child, 'SIGKILL')), 5000);
    setTimeout(leave, 7000);
    ended();
  };
  for (const signal of Object.keys(signals)) process.on(signal, stop);
  try {
    return await work();
  } finally {
    for (const signal of Object.keys(signals)) process.off(signal, stop);
  }
}

/**
 * One lane of a boost's wave: `swarm boost --task` as its own process, since a lane's clone and
 * session directory are fixed when a process starts. Its log lines are shown under the lane's
 * name as they come. Resolves to the result it printed, or null when it ended without one.
 */
const lanesAtWork = new Set();
// A lane leads its own process group, so stopping it stops its agent and its checks with it.
const OWN_GROUP = process.platform !== 'win32';
const stopLane = (child, signal) => {
  try {
    if (OWN_GROUP) process.kill(-child.pid, signal);
    else child.kill(signal);
  } catch { /* it has ended */ }
};
function boostLane({ lane, task }, pass) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [process.argv[1], 'boost', '--task', task, ...pass, '--json'], { env: { ...process.env, SWARM_LANE: lane }, stdio: ['ignore', 'pipe', 'pipe'], detached: OWN_GROUP });
    lanesAtWork.add(child);
    child.on('close', () => lanesAtWork.delete(child));
    let out = '';
    let rest = '';
    const show = (line) => line.trim() && log(`${c.dim(lane)} ${line}`);
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => {
      const lines = (rest + d).split('\n');
      rest = lines.pop();
      lines.forEach(show);
    });
    child.on('error', () => resolve(null));
    child.on('close', () => {
      show(rest);
      try {
        const result = JSON.parse(out.trim().split('\n').pop());
        resolve(result && typeof result === 'object' ? result : null);
      } catch {
        resolve(null);
      }
    });
  });
}

/**
 * `use`: 'guided' (first --start), 'unattended' (run, review, maintain, lint) or 'info' (quota).
 * Capabilities decide, not names: a runner held from guided starts is refused there, and one whose
 * quota Swarm can neither read nor stop at a dollar amount never runs unattended.
 */
export async function pickRunner(args, config, use = 'unattended') {
  // With no runner named, the first installed CLI that can work: one that is signed out is passed over.
  const { usable, signedOut } = args.runner || config.runner ? { usable: [], signedOut: [] } : splitLogins(await runnerLogins());
  const name = args.runner || config.runner || usable[0];
  // An error that a sign-in would cure carries the signed-out CLIs, so a run can report it as its result.
  const stopped = (message) => Object.assign(new Error(message), signedOut.length ? { signedOut } : {});
  if (!name && signedOut.length) throw stopped(`${signedOut.map((s) => s.name).join(' and ')} cannot start: signed out. Run: ${signedOut[0].fix}`);
  if (!name) throw new Error(`No agent CLI found. Install one of ${agentNames.join(', ')} and sign in.`);
  const runner = getRunner(name);
  // When the CLI that would have run is signed out, the one taken in its place may not fit: say so.
  const hint = signInHint(signedOut);
  if (use === 'guided' && runner.guided === false) throw stopped(`${name} is not offered for first contributions yet. Use ${guidedNames.join(', ')}.${hint}`);
  if (use === 'unattended' && runner.quota === 'none') {
    if (!runner.stopsAtBudget) throw stopped(`Swarm can't read ${name}'s quota or stop it at a dollar amount, so it does not run ${name} unattended (run, schedules, review, maintain, lint) for now.${hint}`);
    warn(`Swarm can't read ${name}'s quota, so it does not check it. Your provider bills each attempt, and Swarm stops each one at the --budget-usd cap.`);
  }
  return runner;
}

/** What a first contribution says instead of a quota check, for a runner billed by API key or provider. */
export function quotaUnknown(runner, config = {}) {
  // The same per-attempt limits `first --start` uses (runOptions with the config only).
  const limit = runner.stopsAtBudget ? `Swarm stops it at ${fmtUsd(Number(config.budgetUsd ?? 3))}` : 'it is limited to 30 minutes, not a dollar amount';
  return `Swarm can't read ${runner.name}'s quota, so it does not check it. Your provider bills this one attempt; ${limit}.`;
}

function describeWindow(label, w) {
  if (!w) return `${label}: unknown`;
  const used = w.utilization == null ? 'unknown' : `${Math.round(w.utilization * 100)}% used`;
  const reset = w.resetsAt ? `, resets in ${fmtDuration(new Date(w.resetsAt) - Date.now())}` : '';
  return `${label}: ${used}${reset}`;
}

/**
 * Decide whether donating now would eat into quota the volunteer needs. With `pace`, also project
 * the volunteer's own use until each window resets and give only what looks spare (src/pacing.mjs).
 */
export function quotaDecision(rateLimit, { reserve = 0.2, onlyIfExpiringHours, pace = false, now = new Date() } = {}) {
  const base = flatDecision(rateLimit, { reserve, onlyIfExpiringHours, now });
  if (!pace) return base;
  const allowance = paceAllowance(rateLimit, { now, reserve });
  if (base.go && allowance.known && allowance.fraction < MIN_PACED_SHARE) {
    const label = allowance.limiting === 'weekly' ? 'weekly' : '5-hour';
    return { go: false, paced: true, reason: `only ${Math.round(allowance.fraction * 100)}% of your ${label} quota looks spare before it resets`, allowance };
  }
  return { ...base, allowance };
}

/** Below this share of a window, a run is not worth starting. */
const MIN_PACED_SHARE = 0.02;

/** Pacing is on unless the config says `"pace": false` or the command line says --no-pace. */
export const paceOn = (args = {}, config = {}) => config.pace !== false && !args['no-pace'];

function guidedReserve(config) {
  const value = config.reserve ?? 0.2;
  const reserve = typeof value === 'string' && value.trim() ? Number(value) : value;
  if (!Number.isFinite(reserve) || reserve < 0 || reserve > 1) throw new Error('Invalid quota reserve. Set reserve between 0 and 1 in config.json.');
  return reserve;
}

// Guided starts require evidence for every applicable window. Only the guided Codex
// reader can distinguish an explicitly weekly-only plan from an incomplete reading.
export function guidedQuotaDecision(runnerName, limits, config = {}, now = new Date()) {
  const { weekly, fiveHour, weeklyOnly, status } = limits ?? {};
  if ([status, weekly?.status, fiveHour?.status].includes('rejected')) {
    return { go: false, reason: 'You are currently rate limited. Wait for your quota to reset and retry.' };
  }
  const single = runnerName === 'codex' && weeklyOnly === true && fiveHour == null;
  const current = w => Number.isFinite(w?.utilization) && w.utilization >= 0 && w.utilization <= 1 &&
    typeof w.resetsAt === 'string' && Date.parse(w.resetsAt) > now;
  if (!current(weekly) || (!single && !current(fiveHour))) {
    const reason = runnerName === 'codex'
      ? 'Need both current quota windows or a confirmed weekly-only Codex plan. Check `codex login status` and your connection, then retry. After using Codex, `swarm quota --runner codex` shows the local estimate for 15 minutes.'
      : 'Need both current quota windows. Check your login and run `swarm quota --runner claude` before retrying.';
    return { go: false, reason };
  }
  // One explicitly approved attempt can use available quota above the reserve.
  // Forecast pacing still governs ordinary runs, including automated donations.
  return quotaDecision(limits, { reserve: guidedReserve(config), pace: false, now });
}

// Sign-in and probe capabilities are shared by connect and first --start.
const guidedRunners = new Map([
  ['codex', { status: ['login', 'status'], login: 'codex login', freeProbe: true }],
  ['claude', { status: ['auth', 'status'], login: 'claude auth login', freeProbe: false }],
]);

async function guidedPreflight(runner, config, { connecting = false } = {}) {
  const { name } = runner;
  const profile = guidedRunners.get(name);
  if (!profile && runner.quota !== 'none') throw new Error('Choose a supported runner for a first contribution.');
  if (!(await which(name))) throw Error('Install and sign in to ' + name + ' first.');
  const outdated = await runner.checkVersion?.();
  if (outdated) throw new Error(outdated);
  // No sign-in status or quota to read: a bad key or provider fails the run before it starts.
  if (runner.quota === 'none') return;
  const auth = await run(name, profile.status, { timeoutMs: 10_000, maxBuffer: 0 }).catch(() => null);
  if (auth?.code !== 0 || auth.timedOut) {
    throw new Error('Could not confirm sign-in. Run `' + profile.login + '`, then retry.');
  }
  guidedReserve(config); // Reject bad configuration before a paid Claude probe.
  if (connecting && !profile.freeProbe) return; // Only Start authorizes a paid request.
  step('Checking your quota');
  let limits;
  try {
    limits = await runner.probeQuota({
      guided: true, checkLocal: sample => guidedQuotaDecision(name, sample, config).go,
    });
  }
  catch { limits = null; } // Give the same recovery steps without echoing private runner output.
  const decision = guidedQuotaDecision(name, limits, config);
  if (!decision.go) throw new Error('Not donating now: ' + decision.reason);
}

function flatDecision(rateLimit, { reserve, onlyIfExpiringHours, now }) {
  if (!rateLimit) return { go: true, reason: 'quota windows unknown for this runner' };
  if (rateLimit.status === 'rejected') return { go: false, reason: 'you are currently rate limited' };
  const cap = 1 - reserve;
  const { weekly, fiveHour } = rateLimit;
  if (weekly?.utilization != null && weekly.utilization >= cap) return { go: false, reason: `weekly quota is ${Math.round(weekly.utilization * 100)}% used; your reserve starts at ${Math.round(cap * 100)}%` };
  if (fiveHour?.utilization != null && fiveHour.utilization >= cap) return { go: false, reason: `5-hour window is ${Math.round(fiveHour.utilization * 100)}% used; your reserve starts at ${Math.round(cap * 100)}%` };
  if (onlyIfExpiringHours != null) {
    if (!weekly?.resetsAt) return { go: false, reason: 'weekly reset time unknown, and --only-if-expiring was set' };
    const hours = (new Date(weekly.resetsAt) - new Date(now)) / 3_600_000;
    if (hours > onlyIfExpiringHours) return { go: false, reason: `weekly window resets in ${Math.round(hours)}h, more than ${onlyIfExpiringHours}h away` };
  }
  return { go: true, reason: 'within your limits' };
}

/**
 * Gathers what the briefing shows: the quota windows, the projects that opted in, the ones the
 * user chose, and what is open in each. Reaching a repository can fail; that project is then
 * listed as unreachable instead of failing the whole briefing.
 */
export async function gatherBriefing({ args = {}, probeQuota = true, identity, onProject, markShipped = false } = {}) {
  const config = loadConfig();
  const cloud = process.env.CLAUDE_CODE_REMOTE === 'true';
  const reserve = Number(args.reserve ?? config.reserve ?? 0.2);
  let rateLimit = null;
  // A cloud session has no quota windows to read, and asking would itself spend quota there.
  if (probeQuota && !cloud) {
    const name = args.runner || config.runner || splitLogins(await runnerLogins()).usable[0];
    if (name) rateLimit = await getRunner(name).probeQuota().catch(() => null);
  }
  const decision = rateLimit ? quotaDecision(rateLimit, { reserve, pace: paceOn(args, config) }) : null;
  const registry = registryProjects(registryFile());
  const list = targets(args, config);
  const chosen = list.map((t) => (t.project ? `${t.repo}#${t.project}` : t.repo));
  const usingDefault = !(args.repo || process.env.SWARM_REPO) && !(config.chosen || []).length;
  const tasksByRepo = {};
  const activity = {};
  const milestones = {};
  const boostInputs = {};
  const shipped = [];
  const now = new Date();
  const access = {};
  const drafts = {};
  // What is outstanding in the chosen repositories, in the order to deal with it: work waiting
  // for review or merge, pull requests that are not submissions (a release), then every task.
  const agenda = { waiting: [], otherPullRequests: [], tasks: [] };
  const chosenRepo = (spec) => list.some((t) => t.repo === spec);
  for (const spec of new Set([...list.map((t) => t.repo), ...registry.map((p) => p.repo)])) {
    try {
      const { mirror, board } = await openRepo(spec, identity);
      // Could a finished task be submitted from here? Asked first, so a run that could not is
      // never started, and so the reason given is this one rather than whatever fails next.
      access[spec] = await board.access();
      const claims = await board.claims(mirror.projects);
      const receipts = readLedger(mirror.dir);
      const rows = openTasks(mirror.projects, mirror.dir, claims, { unpublished: board.unpublished, rejected: board.rejected });
      const summaries = projectSummaries(mirror.dir, receipts, { now, claims, times: await pullTimes(board) });
      const projects = summaries.filter(p => chosen.includes(spec) || chosen.includes(`${spec}#${p.id}`));
      shipped.push(...deliveredNotices({ me: identity?.id, repo: spec, projects, receipts, now, mark: markShipped }));
      for (const p of summaries) {
        if (onProject && chosenRepo(spec)) onProject(spec, projectSnapshot(spec, p, { claims, receipts, rows, worker: identity?.id }));
        if (!p.milestone) continue;
        const id = `${spec}#${p.id}`;
        milestones[id] = p.milestone;
        const current = p.milestones.find((m) => m.id === p.currentMilestone);
        boostInputs[id] = { milestone: current.id, tasks: current.tasks, history: p.history, usdPerUnit: p.usdPerUnit };
      }
      tasksByRepo[spec] = rows.map((r) => ({
        project: r.project.id,
        projectName: r.project.name,
        projectDescription: r.project.description,
        ref: r.task.ref,
        title: r.task.title,
        size: r.task.size,
        state: r.state,
        outcome: r.task.outcome ?? null,
        feature: r.task.feature ?? null,
      }));
      // Agents on each project now: submitted and waiting for review, or holding a live claim.
      const submitted = await board.submissions();
      if (chosenRepo(spec)) {
        agenda.waiting.push(...submitted.map((s) => ({ ref: s.taskRef, url: s.url, mine: Boolean(s.mine) })));
        if (await board.canPush?.().catch(() => false)) agenda.otherPullRequests.push(...((await board.otherPullRequests?.().catch(() => [])) || []));
        const wanted = (ref) => list.some((t) => t.repo === spec && (!t.project || ref.startsWith(`${t.project}/`)));
        agenda.tasks.push(...tasksByRepo[spec].filter((t) => t.state !== 'done' && wanted(t.ref)).map(({ ref, title, size, state }) => ({ ref, title, size, state })));
      }
      // A chosen project with nothing open: the issue a run would draft a task from (issue-tasks.mjs).
      for (const target of list.filter((t) => t.repo === spec)) {
        const project = soleProject(mirror, target);
        if (!canDraft(project, rows, claims, mirror.dir)) continue;
        const issue = await issueForDraft({ board, mirror }, target).catch(() => undefined); // unread, which is not "none"
        if (issue) drafts[`${spec}#${project.id}`] = { number: issue.number, title: issue.title, url: issue.html_url };
        else if (issue === null && await mayProbe({ board, mirror }, target)) drafts[`${spec}#${project.id}`] = { probe: true, title: 'Test the project and file what fails' };
        else if (issue === null && await mayPlanStep({ board, mirror }, target)) drafts[`${spec}#${project.id}`] = { probe: true, step: true, title: 'Plan one step toward the vision' };
      }
      const has = (taskRef, worker) => submitted.some((x) => x.taskRef === taskRef && String(worker).startsWith(String(x.worker).slice(0, 8)));
      for (const p of mirror.projects) {
        const finishing = submitted.filter((x) => x.taskRef.startsWith(`${p.id}/`)).length;
        let working = 0;
        for (const [taskRef, list] of claims) if (taskRef.startsWith(`${p.id}/`)) working += list.filter((c) => !c.submitted && !has(taskRef, c.worker)).length;
        activity[`${spec}#${p.id}`] = { finishing, working };
      }
    } catch (err) {
      tasksByRepo[spec] = { error: String(err.message).split('\n')[0] };
    }
  }
  const update = skillUpdate();
  shipped.sort((a, b) => Date.parse(b.shippedAt) - Date.parse(a.shippedAt));
  const briefing = buildBriefing({ shipped, rateLimit, decision, allowance: decision?.allowance || null, reserve, cloud, registry, chosen, usingDefault, tasksByRepo, activity, milestones, boostInputs, now, access, drafts, waiting: held().length });
  // A newer release than the installed plugin is running: its instructions come with it.
  return { ...briefing, agenda, ...(update ? { skillUpdate: update } : {}) };
}

// The MCP parent presents and remembers notices in the finished job's offers.
function showShipped(here, target, args) {
  if (args['dry-run'] || process.env.SWARM_MCP_JOB) return;
  const receipts = readLedger(here.mirror.dir);
  const projects = projectSummaries(here.mirror.dir, receipts).filter(p => !target.project || p.id === target.project);
  for (const notice of deliveredNotices({ me: here.identity.id, repo: target.repo, projects, receipts, mark: true })) {
    log(notice.text);
    log(notice.share);
  }
}

// An explicit refresh reads one repository and never probes the volunteer's plan.
export async function gatherProject({ repo, project, task, run, cwd }) {
  const identity = loadIdentity();
  const { mirror, board } = cwd ? { mirror: { dir: cwd } } : await openRepo(repo, identity);
  const receipts = readLedger(mirror.dir);
  const claims = await board?.claims(mirror.projects).catch(() => null);
  const times = board ? await pullTimes(board) : new Map();
  const rows = claims ? openTasks(mirror.projects, mirror.dir, claims, { unpublished: board.unpublished, rejected: board.rejected }) : [];
  const id = project || task?.split('/')[0];
  const projects = projectSummaries(mirror.dir, receipts, { claims: claims || new Map(), times });
  const p = id ? projects.find(p => p.id === id) : projects[0];
  if (!p) throw new Error('No matching Swarm project.');
  const snapshot = projectSnapshot(repo, p, { claims, receipts, rows, worker: identity?.id });
  const view = projectView(snapshot, { task, run });
  if (view.focusPr && board?.pullState && !run?.running) {
    const github = await board.pullState(view.focusPr).catch(() => null);
    if (github) return projectView(snapshot, { task, run, github });
  }
  return view;
}

/** The project a run works on in this repository: the one chosen, or the only one. */
const soleProject = (mirror, target) => (target.project ? mirror.projects.find((p) => p.id === target.project) : mirror.projects.length === 1 ? mirror.projects[0] : null);

/** The highest-priority issue a task could be drafted from in this repository, or null. `skip` holds the numbers already tried. */
export async function issueForDraft(here, target, skip = new Set()) {
  const project = soleProject(here.mirror, target);
  if (!here.board.proposeTask || !project) return null; // issues live on GitHub only
  const { issues, taken } = await sourceIssues(here); // an unread board is the caller's to handle: it is not an empty one
  return rankIssues(issues, { taken, projectId: project.id, projectIds: here.mirror.projects.map(p => p.id) })
    .find(issue => !skip.has(issue.number) && !draftHeld({ ...here, project, issue }) && draftSlotAvailable(here.mirror.dir, project, issue.number)) || null;
}

/**
 * Whether a run with nothing to draft may test the project and file what it proves. That opens an
 * issue in the project's name, so only a maintainer's run does it, and only while there is room
 * (probeRoom). A board that cannot be read is not an empty one: the answer is then no.
 */
export const mayProbe = (here, target) => mayFile(here, target, probeHeld);

/** The same for planning one step toward the vision. Without a vision there is no prompt, so no step. */
export const mayPlanStep = (here, target) => mayFile(here, target, (ctx) => !nextStepPrompt({ project: ctx.project, files: {} }) || stepHeld(ctx));

async function mayFile(here, target, held) {
  const project = soleProject(here.mirror, target);
  if (!here.board.proposeTask || !project || held({ ...here, project })) return false;
  if (!(await here.board.canPush?.().catch(() => false))) return false;
  return sourceIssues(here).then(probeRoom, () => false);
}

/** With an empty queue, what the run did for the queue instead: one outcome per attempt (refillQueue). */
export async function planFromIssues(here, runner, target, args, goOn) {
  const project = soleProject(here.mirror, target);
  const ctx = { ...here, runner, project, opts: await runOptions(args, here.config, project) };
  let unread = false; // issues that could not be listed may still be there: drafting from them comes before testing
  const results = await refillQueue({
    nextIssue: (skip) => issueForDraft(here, target, skip).catch(() => ((unread = true), null)),
    draft: (issue) => proposeIssueTask({ ...ctx, issue }),
    probe: async () => (!unread && (await mayProbe(here, target)) ? proposeFinding(ctx) : null),
    // Only for code whose test for a defect found nothing, now or in the last 7 days. A test that
    // broke off, or a proven defect that could not be filed, leaves no hold and so no step.
    // Issues live on GitHub only: a git board has no repository to hold a probe on (mayFile).
    plan: async () => (!unread && here.board.proposeTask && project && probeHeld(ctx) && (await mayPlanStep(here, target)) ? proposeFinding({ ...ctx, planning: true }) : null),
    goOn,
  });
  // Planning leaves a trace like any task: what it cost, what it left, and why the agent could not
  // start when it could not. Other reasons stay in the log: they can quote the issue or the agent.
  for (const res of results) {
    if (!('usage' in res)) continue; // no agent was run for it: nothing was spent and nothing is new
    record({
      repo: here.repo.slug, task: `${project.id}/${Number.isInteger(res.issue) ? `issue-${res.issue}` : 'found'}`, status: res.status, usage: res.usage, runner: runner.name,
      ...(res.where ? { where: res.where } : {}), ...(res.setupError ? { error: plainLine(res.setupError) || 'the agent could not start', setup: true } : {}),
    });
  }
  return results;
}

/** Options for the protected merge step, from the command line. */
async function mergeOptions(ctx, sub, args) {
  const project = ctx.mirror.projects.find((p) => p.id === sub.taskRef.split('/')[0]);
  const opts = await runOptions(args, ctx.config, project);
  return { sandbox: opts.sandbox, force: Boolean(args.force), dryRun: Boolean(args['dry-run']) };
}

/** Only the manual merge command offers a follow-up, after the board confirms success. */
export function mergeSuggestion(taskRef, args = {}) {
  if (args.json || args['dry-run'] || !/^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*$/.test(taskRef)) return null;
  const [project] = taskRef.split('/');
  return `Want another fix for ${project}? Choose a different issue and a reviewer. See swarm new-task --help.`;
}

/** One maintainer's pass over the open submissions. Returns the counts and what it spent. */
export async function maintainPass(ctx, runner, args, { max = Number(args.max ?? 5), projectId } = {}) {
  const subs = (await ctx.board.submissions()).filter((s) => !projectId || s.taskRef.split('/')[0] === projectId).slice(0, max);
  const done = { reviewed: 0, merged: 0, waiting: 0, closed: 0, conflicting: 0, refused: 0, costUsd: 0 };
  if (!subs.length) {
    ok('No open submissions.');
    return done;
  }
  for (const sub of subs) {
    let justVerified = false;
    try {
      // Checked first, so no review is spent on work that can no longer merge.
      // A failed check is no answer: carry on as before rather than skip the submission.
      if (await ctx.board.conflicts?.(sub).catch(() => false)) {
        if (args['dry-run']) {
          warn(`${sub.taskRef} (${sub.id}): conflicts with the base branch. It would be closed (dry run).`);
          done.refused++;
        } else {
          const closed = await ctx.board.retire(sub);
          if (closed) {
            done.conflicting++;
            fail(`Closed ${sub.taskRef} (${sub.id}): it conflicts with the base branch. Not a rejection: the task is open for another attempt.`);
          } else {
            warn(`${sub.taskRef} (${sub.id}): conflicts with the base branch. ${closed === false ? 'It changed since the check; the next pass looks again.' : 'Closing it needs push access.'}`);
            done.refused++;
          }
        }
        continue;
      }
      const project = ctx.mirror.projects.find((p) => p.id === sub.taskRef.split('/')[0]);
      const review = async () => {
        if ((sub.mine && !ownerMayApprove(project)) || (await alreadyReviewed(ctx, sub))) return;
        const res = await reviewSubmission({ ...ctx, runner, sub, opts: await runOptions(args, ctx.config, project) });
        done.costUsd += res.usage?.costUsd || 0;
        if (res.status === 'reviewed') done.reviewed++;
        justVerified = res.verdict === 'approve';
      };
      const merge = async () => mergeIfReady(ctx, sub, { ...(await mergeOptions(ctx, sub, args)), runChecks: !justVerified });
      // A change the project merges without review gets none here first: mergeIfReady runs its checks.
      const unread = Boolean(project?.review?.auto) && (await needsNoReview(ctx, sub).catch(() => false));
      if (!unread) await review();
      let res = await merge();
      // Left unread, yet it did not merge and nobody said no (its checks fail here, say): it is
      // reviewed after all, so it is closed or merged like any other and never holds its task.
      if (unread && !res.merged && !res.rejected && !args['dry-run']) {
        await review();
        res = await merge();
      }
      if (res.regression) {
        done.merged++;
        done.regression = sub.taskRef;
        process.exitCode = 1; // a scheduler sees the failure; the next pass would merge onto a broken branch
        warn(`Stopping: ${ctx.mirror.branch} fails ${sub.taskRef}'s checks after merging it. Fix or revert it before merging more.`);
        break;
      }
      if (res.merged) done.merged++;
      else if (res.rejected && !args['dry-run'] && (await withdrawIfRejected(ctx, sub, res)).withdrawn) done.closed++;
      else {
        warn(`${sub.taskRef} (${sub.id}): ${res.reason.split('\n')[0]}`);
        if (res.waiting) done.waiting++;
        else done.refused++;
      }
    } catch (err) {
      done.refused++;
      fail(`${sub.taskRef} (${sub.id}): ${err.message.split('\n')[0]}`);
    }
  }
  log(`\n${c.bold('Maintain')}: ${done.reviewed} reviewed, ${done.merged} merged, ${done.waiting} waiting for review or checks, ${done.closed} closed after rejection, ${done.conflicting} closed for conflicts, ${done.refused} not mergeable.`);
  return done;
}

/**
 * Every project of a checkout as the page and `swarm stats` show it: tasks with their state,
 * the milestones with progress and forecast, and a one-line summary of the current milestone.
 */
export function projectSummaries(root, receipts, { now = new Date(), claims = new Map(), times = new Map() } = {}) {
  return loadProjects(root).map((p) => {
    const done = completedTasks(root, p.id, p.tasks);
    const promiseHistory = receiptHistory(p, receipts, now);
    const history = promiseHistory.map((entry) => {
      const mergedAt = times.get(entry.ref)?.mergedAt;
      return Date.parse(mergedAt) <= +now ? { ...entry, mergedAt } : entry;
    });
    const tasks = p.tasks.map((t) => {
      const live = claims.get(t.ref) || [];
      const review = live.find((c) => c.submitted);
      const state = done.has(t.id) ? 'done' : review ? 'review' : live.length ? 'working' : 'open';
      const start = Date.parse(live[0]?.exp) - p.claimTtlMinutes * 60000;
      const since = review ? times.get(t.ref)?.openedAt : (state === 'working' && Number.isFinite(start) ? new Date(start).toISOString() : null);
      return { ...t, ...(waitsOn(t, done) && { status: 'blocked' }), state, since };
    });
    const plan = roadmap({ ...p, tasks }, { state: (t) => t.state, history, promiseHistory, now });
    const sizes = new Map(tasks.map(t => [t.ref, t.size]));
    const samples = receiptSamples(receipts.filter(r => r.valid && r.kind === 'receipt' &&
      r.project === p.id && Date.parse(r.ts) <= +now), ref => sizes.get(ref));
    const rates = tokensBySize(samples);
    const daily = dailyTokens(samples, { now });
    const delivered = [];
    const signedAt = new Map(promiseHistory.map(r => [r.ref, Date.parse(r.mergedAt)]));
    const maintained = new Set(tasks.filter(t => t.deliveredBy === 'maintainer' && t.state === 'done').map(t => t.ref));
    for (const m of plan.milestones) {
      const tokens = versionEffort(m.tasks, rates);
      m.effort = { tokens, hours: effortHours(tokens, daily) };
      const spec = p.milestones.find(s => s.id === m.id);
      // Receipt directories alone tell the queue to stop. Release credit needs verified records.
      const verified = Date.parse(spec.delivery?.verification?.verifiedAt);
      const covered = m.tasks.every(t => maintained.has(t.ref) || signedAt.get(t.ref) <= verified);
      const delivery = deliveryState(spec, { ...m, complete: m.complete && covered }, now);
      if (delivery) m.delivery = delivery;
      if (delivery?.state === 'available') delivered.push({ promiseAt: delivery.targetAt, shippedAt: delivery.verifiedAt });
      if (m.promise && !m.complete && Number.isFinite(m.forecast?.likely)) {
        m.promise.likelyAt = new Date(+now + m.forecast.likely * 3600000).toISOString();
      }
    }
    const current = plan.milestones.find((m) => m.id === plan.current) || null;
    return {
      id: p.id,
      name: p.name || p.id,
      description: p.description || '',
      vision: p.vision ?? null,
      history,
      usdPerUnit: medianUnitCost(p, receipts, now),
      tasks: tasks.map((t) => ({
        ref: t.ref, title: t.title, size: t.size, outcome: t.outcome ?? null, feature: t.feature ?? null,
        scope: t.scope, ...(t.deliveredBy && { deliveredBy: t.deliveredBy }),
        ...(t.reviewer ? { reviewer: t.reviewer, reviewHours: t.reviewHours } : {}),
        state: t.state === 'open' && t.status !== 'ready' ? t.status : t.state,
      })),
      milestones: plan.milestones,
      ...(plan.milestones.length && { promises: promisesKept(delivered) }),
      currentMilestone: plan.current,
      backlog: plan.backlog,
      milestone: current && {
        id: current.id, title: current.title, benefit: current.benefit, percent: current.percent,
        forecast: current.forecast, effort: current.effort,
        ...(current.promise && { promise: current.promise }),
        ...(current.delivery && { delivery: current.delivery }),
        eta: current.forecast ? `likely ${current.forecast.likelyText} · 85% ${current.forecast.conservativeText}` : null,
        line: milestoneLine(current),
      },
    };
  });
}

/**
 * Stats for `swarm stats` and the connector: from a checkout (`args.cwd`) or the chosen
 * repository's mirror. Reading only: a machine without an identity is simply not on the board.
 */
export async function gatherStats({ args = {} } = {}) {
  const identity = loadIdentity();
  if (args.cwd) {
    const root = path.resolve(args.cwd);
    const receipts = readLedger(root);
    return buildStats({ board: leaderboard(receipts), projects: projectSummaries(root, receipts), me: identity?.id || null, models: ledgerScorecard(receipts) });
  }
  // Every repository the user chose, and in each only the projects they chose.
  const receipts = [];
  const projects = [];
  const byRepo = new Map();
  for (const t of targets(args, loadConfig())) byRepo.set(t.repo, [...(byRepo.get(t.repo) || []), t.project]);
  for (const [repo, picks] of byRepo) {
    const { mirror, board } = await context(args, { needsIdentity: false, repoSpec: repo });
    const root = mirror.dir;
    // A board outage must not prevent reading the merged ledger.
    const [claims, times] = await Promise.all([board.claims(mirror.projects).catch(() => undefined), pullTimes(board)]);
    const mine = readLedger(root);
    receipts.push(...mine);
    const all = picks.some((x) => !x);
    projects.push(...projectSummaries(root, mine, { claims, times }).filter((p) => all || picks.includes(p.id)));
  }
  return buildStats({ board: leaderboard(receipts), projects, me: identity?.id || null, models: ledgerScorecard(receipts) });
}

/**
 * The model scorecard from a ledger. The ledger holds merged receipts only, so each one is a
 * merged pull request; reviews and closed pull requests live on the board, not in the checkout.
 */
export function ledgerScorecard(receipts, { reviews = [], pulls } = {}) {
  const merged = receipts.filter((r) => r.valid && r.kind === 'receipt');
  const rows = modelScorecard({ receipts: merged, reviews, pulls: pulls ?? merged.map((r) => ({ work: r.work, merged: true, closed: true })) });
  // Without the board's pull requests, rejected submissions are unknown: no submitted count, no rate.
  return pulls ? rows : rows.map((r) => ({ ...r, submitted: null, rejected: null, mergeRate: null }));
}

// Only practices and explicitly opted-in CI send names to npm. Bound work, deduplicate targets and
// decline redirects. Failed or incomplete lookups stay explicitly unchecked.
export async function fetchRegistry(changes, { fetchFn = globalThis.fetch } = {}) {
  const names = new Set();
  for (const ch of changes) {
    if (ch.ecosystem !== 'npm' || !['added', 'changed'].includes(ch.kind)) continue;
    const { pkg } = resolveSpec(ch.name, ch.to);
    if (pkg) names.add(pkg);
    if (names.size === 32) break;
  }
  const npm = Object.create(null);
  const signal = AbortSignal.timeout(10_000);
  const queue = [...names];
  async function fetchNext() {
    while (queue.length && !signal.aborted) {
      const name = queue.shift();
      try {
        const url = 'https://registry.npmjs.org/' + name.replace('/', '%2F');
        const response = await fetchFn(url, { redirect: 'error', signal });
        if (!response.ok) continue;
        const doc = await response.json();
        const latest = doc['dist-tags']?.latest;
        if (!latest || !doc.versions?.[latest] || (doc.name && doc.name !== name)) continue;
        const deprecated = Object.fromEntries(Object.entries(doc.versions).filter(([, v]) => v?.deprecated).map(([k, v]) => [k, String(v.deprecated)]));
        npm[name] = { latest, deprecated, published: doc.time || {} };
      } catch { /* offline, timeout or malformed registry reply */ }
    }
  }
  await Promise.all(Array.from({ length: Math.min(queue.length, 3) }, fetchNext));
  return { npm };
}

function printPractices(task, findings, json) {
  if (findings.some(f => f.level === 'fail')) process.exitCode = 1;
  if (json) return log(JSON.stringify({ task, findings }, null, 2));
  if (!findings.length) return ok('Practice checks passed for ' + task);
  for (const f of findings) (f.level === 'fail' ? fail : f.level === 'warn' ? warn : step)(f.code + ': ' + f.message);
}

const registryFile = () => readJson(path.join(path.dirname(fileURLToPath(import.meta.url)), 'registry.json'));

async function inspectBoard(repoSpec) {
  const { mirror, board } = await context({}, { needsIdentity: false, repoSpec });
  const claims = await board.claims(mirror.projects);
  return { mirror, board, available: openTasks(mirror.projects, mirror.dir, claims, {
    unpublished: board.unpublished, rejected: board.rejected,
  }) };
}

const commands = {
  async supply(args) {
    const report = await supply(catalogEntries(registryFile()), inspectBoard);
    if (args.json) return log(JSON.stringify(report, null, 2));
    log(report.count + ' verified starters across ' + report.repositories + ' repositories. Shortfall against 20 is ' + report.shortage + '.');
    for (const repo of report.unreachable) warn('Unavailable board, excluded from count — ' + repo);
    for (const repo of report.incomplete) warn('Issue suggestions unavailable — ' + repo);
    for (const row of report.suggestions) log(row.preview);
    for (const url of report.candidates) log('Review for possible import — ' + url);
  },

  async connect(args) {
    const { repo, task, runner } = args;
    const listed = catalogEntries(registryFile());
    const entryFor = (repo, task) => validTask(task) && listed.find(e => e.repo === repo && e.project === task.split('/')[0]);
    const device = repo === undefined && task === undefined;
    if (!guidedNames.includes(runner) || (!device && !entryFor(repo, task))) {
      throw Error(runner ? 'Choose a listed project, a task and an installed runner from the project page.'
        : 'Use swarm connect --runner ' + guidedNames.join('|') + ' [--repo owner/name --task project/task]');
    }
    await guidedPreflight(getRunner(runner), loadConfig(), { connecting: true });
    if (getRunner(runner).quota === 'none') warn(quotaUnknown(getRunner(runner), loadConfig()));
    const checkTarget = async (board, repo, ref) => {
      if (!currentRepository(entryFor(repo, ref), await board.api('GET', board.repoPath))) {
        throw Error('The listed repository changed or is unavailable. Check the project page again.');
      }
    };
    if (device) {
      if (!listed.length) throw Error('No listed projects to connect to.');
      const login = await new GitHubBoard({ repo: listed[0].repo }).login();
      const pair = await pairDevice({ runner, login, listed: c => Boolean(entryFor(c.repo.toLowerCase(), c.ref)) }, async choice => {
        step('Starting ' + choice.ref + ' in ' + choice.repo);
        try {
          const repo = choice.repo.toLowerCase();
          const { mirror, board } = await inspectBoard(repo);
          await checkTarget(board, repo, choice.ref);
          await commands.first({ _: [], repo, task: choice.ref, runner, start: mirror.base });
        } catch (error) { fail(error.message); } // one failed start does not end the session or its exit status
        log('Ready for the next task. Ctrl+C disconnects this computer.');
      });
      log('Open this private link on this computer. Do not share it. Keep this terminal open: for 8 hours, any open task on the page starts with one click. Ctrl+C disconnects.');
      return log(pair.url);
    }
    const { mirror, board, available } = await inspectBoard(repo);
    await checkTarget(board, repo, task);
    const preview = firstPreview(available.filter(r => r.task.ref === task).map(r => ({ ...r, repo, github: repo, base: mirror.base })));
    if (preview.start) preview.start += ' --runner ' + runner;
    log(renderFirst(preview));
    if (!preview.task) return;
    const pair = await pairTask({ repo, ref: task, runner, login: await board.login() }, async () => {
      await checkTarget(board, repo, task);
      await commands.first({ _: [], repo, task, runner, start: preview.base });
    });
    log('Open this private link on this computer within 10 minutes. Do not share it. Ctrl+C cancels pairing.');
    log(pair.url);
  },

  async presence(args) {
    console.log(JSON.stringify(await presence(args)));
  },

  async 'sponsor-work'(args) {
    const [action] = args._;
    const needed = action === 'start' ? ['plan'] : action === 'finish' ? ['session', 'changes'] : ['session'];
    if (args._.length !== 1 || !['start', 'read', 'finish', 'abandon', 'patch'].includes(action) ||
        needed.some((k) => typeof args[k] !== 'string' || !args[k]) ||
        Object.keys(args).some((k) => !['_', 'json', ...needed].includes(k))) {
      throw new Error('Use sponsor-work start --plan <file> or read|finish|abandon|patch --session <id>. Finish requires --changes <file>.');
    }
    if (action === 'patch') {
      const doc = readSponsorCandidate(args.session);
      return process.stdout.write(args.json ? JSON.stringify(doc, null, 2) + '\n' : doc.patch);
    }
    const result = action === 'start' ? await startSponsorWork(readJson(args.plan))
      : await sponsorWork({ action, session: args.session, changes: args.changes ? readJson(args.changes) : undefined });
    log(JSON.stringify(result, null, 2));
  },

  async sponsor(args) {
    if (args._.length !== 1 || Object.keys(args).some((key) => !['_', 'json', 'dry-run'].includes(key))) {
      throw new Error('Usage: swarm sponsor owner/name [--dry-run] [--json]');
    }
    const result = await previewSponsor(args._[0], { dryRun: Boolean(args['dry-run']) });
    if (args.json) return log(JSON.stringify(result, null, 2));
    const { project, policy, base, excluded, scanned, issueAuthors, saved, more } = result;
    log(project.repo + ' @ ' + base.slice(0, 12) + ' · local preview only');
    log(policy.reason);
    log('Policy files: ' + (policy.evidence.map((file) => file.path).join(', ') || 'none found'));
    log('Detected checks (not run): ' + project.verify.map((step) => step.run).join(', '));
    log('Scanned ' + scanned + ' issues' + (more ? ' (more available)' : '') +
        ' · ' + excluded.assigned + ' assigned · ' + excluded.linked + ' linked to a PR · ' +
        excluded.incomplete + ' incomplete · ' + excluded.other + ' other exclusions');
    log('Eligible issues (up to 20): ' + project.tasks.length);
    for (const task of project.tasks) {
      const author = issueAuthors[task.issue];
      log('  ' + task.url + ' ' + (author ? '@' + author : '(unknown author)') + ' — ' + task.title);
    }
    log(saved ? 'Saved signed snapshot to ' + saved : 'Dry run. No snapshot saved.');
    log('No projects selected, agents started or pull requests opened.');
  },

  async init(args) {
    // The handle is published in every receipt, so never default it to the OS account name.
    const identity = createIdentity({ handle: args.handle || (await defaultHandle()) });
    const config = { ...loadConfig() };
    if (args.repo) config.repo = args.repo;
    if (args.runner) config.runner = args.runner;
    if (args.tier) config.tier = checkTier(args.tier);
    writeJson(configFile(), config);
    ok(`Worker ${c.bold(identity.id)} (${identity.handle})`);
    log(c.dim(`  Key stored in ${path.join(SWARM_ROOT, 'identity.json')}. It signs your receipts and never leaves this machine.`));
    log(`\nNext: ${c.bold('swarm doctor')}, then ${c.bold('swarm tasks')} and ${c.bold('swarm run')}.`);
  },

  async doctor(args = {}) {
    // With --json, stdout carries one document at the end; anything logged on the way goes to stderr.
    const checks = [];
    const prevSink = args.json ? setLogSink((l) => process.stderr.write(l + '\n')) : null;
    const line = (good, label, detail = '') => {
      checks.push({ ok: Boolean(good), label, detail: detail || '' });
      if (!args.json) log(`${good ? c.green('✓') : c.red('✗')} ${label}${detail ? c.dim('  ' + detail) : ''}`);
    };
    let problems = 0;
    const check = (good, label, detail) => {
      if (!good) problems++;
      line(good, label, detail);
    };
    check(Number(process.versions.node.split('.')[0]) >= 20, `node ${process.versions.node}`, 'need 20 or newer');
    check(Boolean(await which('git')), 'git');
    const gh = await which('gh');
    if (process.env.CLAUDE_CODE_REMOTE === 'true') {
      // A cloud session has no gh login of its own: its GitHub connection is injected outside the VM.
      check(Boolean(gh), 'gh installed', "GitHub access comes from this cloud session's connection, for the repositories attached to it");
    } else {
      const auth = gh ? await run('gh', ['auth', 'status']) : { code: 1 };
      check(gh && auth.code === 0, 'gh logged in', 'needed for GitHub-hosted projects');
    }
    // Installed is not enough: a signed-out CLI starts no agent. Asking costs no request.
    for (const c of loginChecks(await runnerLogins())) check(c.ok, c.label, c.detail);
    // When `swarm run` last ended and how, even with nothing to do. Never a failure.
    const lastRun = readLastRun();
    line(true, 'last run', lastRun ? `${lastRun.ts} (${lastRun.status})` : 'none on record');
    try {
      const mode = await pickSandbox({});
      // A cloud session's VM is the sandbox: there is nothing inside it to isolate from, so the
      // self-test below (which expects the home directory to be out of reach) does not apply.
      if (mode === 'cloud-vm') throw Object.assign(new Error('cloud-vm'), { cloudVm: true });
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-doctor-'));
      // Judged from outside: some sandboxes show an empty, writable stand-in for the home
      // directory, so a write "succeeding" inside proves nothing either way.
      const home = os.homedir();
      const escape = path.join(home, '.swarm-escape-test');
      const secret = fs.readdirSync(home).map((n) => path.join(home, n)).find((p) => {
        try {
          return fs.statSync(p).isFile() && fs.statSync(p).size > 0;
        } catch {
          return false;
        }
      });
      const probe = `echo ok > inside.txt || exit 3; echo x > ${JSON.stringify(escape)} 2>/dev/null; ${secret ? `cat ${JSON.stringify(secret)} >/dev/null 2>&1 && exit 4; ` : ''}exit 0`;
      const res = await runSandboxed(probe, { workDir: tmp, mode, timeoutMs: 20_000 });
      const wroteInside = fs.existsSync(path.join(tmp, 'inside.txt'));
      const escaped = fs.existsSync(escape);
      if (escaped) fs.rmSync(escape, { force: true });
      fs.rmSync(tmp, { recursive: true, force: true });
      const why = escaped
        ? 'a write to the home directory got out'
        : res.code === 4
          ? 'a file in the home directory was readable'
          : !wroteInside || res.code !== 0
            ? `could not run in the work directory: ${(res.stderr || '').trim().split('\n').pop() || `exit ${res.code}`}`
            : '';
      check(!why, `sandbox: ${mode}`, why ? `self-test failed: ${why}` : 'home directory hidden, writes confined');
    } catch (err) {
      if (err.cloudVm) check(true, 'sandbox: cloud-vm', "this session's disposable VM is the sandbox; checks run in it directly");
      else check(false, 'sandbox', err.message);
    }
    // The one question that decides whether a run is worth starting: could its result be submitted?
    const spec = targets(args, loadConfig())[0].repo;
    try {
      const { board } = await openRepo(spec, loadIdentity());
      const access = await board.access();
      check(access.ok, `can submit to ${spec}`, access.ok ? (access.route === 'fork' ? 'through your fork' : '') : access.reason);
    } catch (err) {
      check(false, `can submit to ${spec}`, String(err.message).split('\n')[0]);
    }
    const waiting = held().length;
    if (waiting) line(true, `${waiting} finished task${waiting === 1 ? '' : 's'} waiting to be submitted`, 'goes out at the start of the next run');
    // Not a failure: a fresh machine or cloud VM gets its key on first use.
    const id = loadIdentity();
    line(true, id ? `identity ${id.id} (${id.handle})` : 'identity: none yet', id ? '' : 'created automatically on the first run');
    if (prevSink) {
      setLogSink(prevSink);
      process.stdout.write(JSON.stringify({ ok: !problems, checks }, null, 2) + '\n');
    }
    if (problems) process.exitCode = 1;
  },

  async quota(args) {
    const runner = await pickRunner(args, loadConfig(), 'info');
    if (runner.quota === 'none') return warn(`${runner.name} does not share its quota with Swarm.`);
    step(runner.name === 'codex' ? 'Reading local Codex quota windows' : `Asking ${runner.name} for your rate-limit windows (one tiny request)`);
    const rl = await runner.probeQuota();
    if (!rl) return warn(`${runner.name} does not report quota windows here.`);
    if (args.json) return log(JSON.stringify({ ...rl, decision: quotaDecision(rl, { reserve: Number(args.reserve ?? 0.2), pace: paceOn(args, loadConfig()) }) }, null, 2));
    log(describeWindow('5-hour window', rl.fiveHour));
    log(describeWindow('weekly window', rl.weekly));
    const d = quotaDecision(rl, { reserve: Number(args.reserve ?? 0.2), pace: paceOn(args, loadConfig()) });
    log(d.go ? c.green('→ Room to donate.') : c.yellow(`→ Not donating now: ${d.reason}.`));
  },

  /** Before a run: how much quota is left, what the next run will do, and what else could be chosen. */
  async brief(args) {
    const identity = loadIdentity() || createIdentity({ handle: await defaultHandle() });
    const briefing = await gatherBriefing({ args, probeQuota: !args['no-quota'], identity });
    if (args.json) return log(JSON.stringify(briefing, null, 2));
    for (const line of briefing.text) log(line);
    if (briefing.blocked) log(`Reason: ${briefing.blocked.reason}`);
    log('');
    for (const p of briefing.projects) {
      const count = p.openTasks == null ? 'unreachable' : `${p.openTasks} open`;
      log(`${p.chosen ? c.green('●') : c.dim('○')} ${c.bold(p.name)} ${c.dim(p.id)}  ${count}`);
      if (p.description) log(c.dim(`    ${p.description}`));
    }
    log(c.dim('\nChange project with: swarm choose <owner/name>#<project>'));
  },

  /** Projects that opted in, from the registry shipped with this release. */
  async projects(args) {
    const projects = registryProjects(registryFile());
    if (args.json) return log(JSON.stringify(projects, null, 2));
    log(c.bold('Projects that opted in to Swarm') + c.dim('  (choose one with: swarm choose <repo>#<project>)\n'));
    for (const p of projects) log(`  ${`${p.repo}#${p.project}`.padEnd(28)} ${p.name}: ${p.description}`);
  },

  /**
   * The agent-does-it path over a shell, for cloud sessions and any host without the connector.
   * stdout carries one JSON document; progress goes to stderr.
   */
  async task(args) {
    setLogSink((line) => process.stderr.write(line + '\n'));
    const out = (value, failed = false) => {
      process.stdout.write(JSON.stringify(value, null, 2) + '\n');
      if (failed) process.exitCode = 1;
    };
    const sessions = await import('./session.mjs');
    const identity = loadIdentity() || createIdentity({ handle: await defaultHandle() });
    const action = args._[0];
    if (action === 'begin') {
      return out(await sessions.beginSession({ identity, targets: targets(args, loadConfig()), taskRef: args.task, agent: args.agent, model: args.model, mode: 'shell' }));
    }
    if (action === 'status') return out({ unfinishedSession: sessions.activeSession()?.id || null });
    if (!args.session) throw new Error('--session <id> is required (it is in the output of `swarm task begin`).');
    if (action === 'pulse') return out(await sessions.pulseSession(args.session, { identity }));
    if (action === 'finish') {
      const res = await sessions.finishSession(args.session, { identity, summary: args.summary });
      return out(res, !res?.ok);
    }
    if (action === 'abandon') return out(await sessions.abandonSession(args.session, { identity, reason: args.reason }));
    throw new Error('Usage: swarm task begin | pulse | finish | abandon | status');
  },

  /** Print this worker's key so a cloud environment can sign as the same worker (SWARM_IDENTITY). */
  async identity(args) {
    const id = needIdentity();
    if (args._[0] !== 'export') return log(`${id.id} (${id.handle})`);
    log(exportIdentity(id));
  },

  async choose(args) {
    const config = loadConfig();
    const chosen = new Set(config.chosen || []);
    const spec = args._[0];
    if (spec) {
      resolveRepo(spec.split('#')[0]); // validates the form
      if (args.remove) chosen.delete(spec);
      else chosen.add(spec);
      writeJson(configFile(), { ...config, chosen: [...chosen] });
    }
    if (!chosen.size) return log(`No projects chosen yet. Your quota goes to ${c.bold(PKG.swarm.defaultRepo)} by default.\nAdd one with: swarm choose <owner/name>[#project]`);
    log(c.bold('Your quota goes to:'));
    for (const x of chosen) log(`  ${x}`);
  },

  async adopt(args) {
    const setup = args.plan !== undefined;
    if (args._.length !== 1 || Object.keys(args).some(k => !['_', 'json', 'plan', 'open-pr', 'require-checks'].includes(k)) ||
        (setup && (!args.json || !args.plan || args.plan.startsWith('--') || args['open-pr'])) || (args['require-checks'] && (setup || args['open-pr']))) {
      throw new Error('Use swarm adopt <repo> [--json], swarm adopt <repo> --open-pr, swarm adopt <repo> --require-checks or swarm adopt <repo> --plan FILE --json');
    }
    if (args['require-checks']) {
      process.env.GH_HOST = 'github.com';
      const repo = repository(args._[0]);
      const done = await requireChecks(repo, (...call) => new GitHubBoard({ repo }).api(...call));
      if (args.json) return log(JSON.stringify(done, null, 2));
      ok(done.created ? 'verify and swarm-review are now required on the default branch of ' + repo + '.' : 'The rule is already there: nothing changed.');
      if (!done.mergeCommits) warn('Merge commits are off for this repository. Swarm merges with one: allow them in the repository settings.');
      return;
    }
    let plan;
    if (setup) {
      try {
        if (!fs.statSync(args.plan).isFile()) throw new Error('Expected a regular file.');
        plan = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(fs.readFileSync(args.plan)));
      } catch { throw new Error('Cannot read the setup plan. Supply a local UTF-8 JSON file.'); }
    }
    const preview = await previewAdoption(args._[0]);
    if (setup) return log(JSON.stringify(adoptionKit(preview, plan), null, 2));
    if (args['open-pr']) {
      process.env.GH_HOST = 'github.com'; // the preview read github.com: the writes below go nowhere else
      const api = (...call) => new GitHubBoard({ repo: preview.repo }).api(...call);
      // A personal repository set up by its owner: their own approval has to be able to pass the gate.
      const owner = (await api('GET', 'repos/' + preview.repo)).owner;
      const solo = owner?.type === 'User' && owner.id === (await api('GET', 'user')).id;
      const kit = setupPull(preview, (await api('GET', 'repos/' + PKG.swarm.defaultRepo + '/commits/main')).sha, { solo });
      const url = await openSetupPull(kit, api);
      const added = Object.keys(kit.committed ? { ...kit.files, ...kit.workflows } : kit.files);
      if (args.json) return log(JSON.stringify({ url, files: added, solo }, null, 2));
      ok('Draft setup pull request opened: ' + url);
      return log('It adds ' + added.length + ' files and offers nothing to volunteers yet. Follow its checklist to publish your first task.');
    }
    log(args.json ? JSON.stringify(preview, null, 2) : renderAdoption(preview));
  },

  async readiness(args) {
    if (args._.length || Object.keys(args).some(k => !['_', 'project', 'reviewers', 'json'].includes(k))) {
      throw new Error('Use swarm readiness --project <id> [--reviewers <count>] [--json]');
    }
    const result = readiness(process.cwd(), args.project, args.reviewers);
    log(args.json ? JSON.stringify(result, null, 2) : renderReadiness(result));
    if (!result.localPass) process.exitCode = 1;
  },

  async 'import-issue'(args) {
    if (args._.length !== 1 || !args.project || Object.keys(args).some(k => !['_', 'project', 'save-draft'].includes(k))) {
      throw new Error('Use swarm import-issue <github-issue-url> --project <id> [--save-draft]');
    }
    const save = args['save-draft'] === true;
    const result = await importIssue({ root: process.cwd(), project: args.project, url: args._[0], save });
    if (!save) return process.stdout.write(result.draft);
    ok('Saved ' + result.file + '. Add scope, outcome, acceptance criteria and tests before marking ready.');
  },

  async pilot(args) {
    const scoring = args.reports !== undefined;
    const allowed = scoring ? ['_', 'reports', 'json'] : ['_', 'repo', 'project', 'json'];
    if (args._.length || Object.keys(args).some(k => !allowed.includes(k))) throw new Error('Use swarm pilot [--repo <repo>] [--project <id>] or swarm pilot --reports <file>.');
    if (scoring) {
      let reports;
      try { reports = readJson(args.reports); } catch { throw new Error('Cannot read pilot results. Use a local JSON file.'); }
      const r = pilotScore(reports);
      return log(args.json ? JSON.stringify(r, null, 2) : [
        r.reports + '/5 reports, ' + r.unaided + ' unaided preview' + (r.unaided === 1 ? '' : 's') + ', ' + r.verified + ' verified PR' + (r.verified === 1 ? '' : 's') + ' confirmed by the organizer.',
        r.timed ? 'Median time to verification across ' + r.timed + ' timed report' + (r.timed === 1 ? '' : 's') + ' was ' + r.medianMinutes + ' minutes.' : 'No verification times recorded.',
        r.targetMet ? 'Target met. Refill the queue before expanding.' : 'Hold invitations and check where people stopped.',
      ].join('\n'));
    }
    const list = targets(args, loadConfig());
    if (list.length !== 1) throw new Error('Select a single repository with --repo for this pilot.');
    const { repo, board, mirror } = await context(args, { needsIdentity: false, repoSpec: list[0].repo });
    if (!repo.github && !path.isAbsolute(repo.url)) throw new Error('Pilot previews require a GitHub repository or a local checkout.');
    const projectId = list[0].project;
    if (projectId && !mirror.projects.some(p => p.id === projectId)) throw new Error('Unknown pilot project.');
    const claims = await board.claims(mirror.projects);
    const rows = openTasks(mirror.projects, mirror.dir, claims, { projectId, unpublished: board.unpublished, rejected: board.rejected });
    const plan = pilotPlan(repo.github || repo.url, rows);
    log(args.json ? JSON.stringify(plan, null, 2) : renderPilot(plan));
  },

  async first(args) {
    validateFirst(args);
    const starting = args.start !== undefined;
    const rows = [];
    let ctx;
    for (const target of targets(args, loadConfig())) {
      ctx = await context(args, { needsIdentity: false, repoSpec: target.repo });
      const { mirror, board, repo } = ctx;
      if (starting && mirror.base !== args.start) throw new Error('The repository changed. Run swarm first again.');
      const claims = await board.claims(mirror.projects);
      const available = openTasks(mirror.projects, mirror.dir, claims, {
        projectId: target.project, taskRef: args.task, unpublished: board.unpublished, rejected: board.rejected,
      });
      for (const row of available) rows.push({ ...row, repo: repo.github || repo.url, github: repo.github, base: mirror.base });
    }
    const preview = firstPreview(rows);
    if (!starting) {
      const chosen = args.runner && getRunner(args.runner);
      if (chosen && preview.start) preview.start += ' --runner ' + chosen.name;
      if (chosen?.quota === 'none' && preview.task) preview.quota = quotaUnknown(chosen, loadConfig());
      log(args.json ? JSON.stringify(preview, null, 2) : renderFirst(preview));
      if (preview.quota && !args.json) warn(preview.quota);
      return;
    }

    // Starting always requires one explicit repo, task and revision. Skip maintenance,
    // reviews and pending outbox entries, even when the volunteer owns the project.
    if (!preview.task || rows.length !== 1 || preview.task !== args.task) throw new Error('Task unavailable. Run swarm first again.');
    const { project, task } = rows[0];
    const opts = await runOptions({ attempts: 1 }, ctx.config, project);
    if (!['seatbelt', 'bwrap', 'docker'].includes(opts.sandbox)) throw new Error('A local sandbox is required for a first contribution.');
    const runner = await pickRunner(args, ctx.config, 'guided');
    // A runner billed by API key or provider has no quota to read: say so plainly instead.
    if (runner.quota === 'none') warn(quotaUnknown(runner, ctx.config));
    await guidedPreflight(runner, ctx.config);
    ctx.identity ??= createIdentity({ handle: await defaultHandle() });
    ctx.board.identity = ctx.identity;
    const access = await ctx.board.access({ prepare: true });
    if (!access.ok) throw new Error('Cannot submit from here: ' + access.reason);
    const result = await workOn({ ...ctx, runner, project, task, opts });
    if (result.status === 'lost-claim' || result.status === 'failed') process.exitCode = 1;
  },

  async tasks(args) {
    const all = [];
    for (const target of targets(args, loadConfig())) {
      const { mirror, board, repo } = await context(args, { needsIdentity: false, repoSpec: target.repo });
      const claims = await board.claims(mirror.projects);
      const rows = openTasks(mirror.projects, mirror.dir, claims, { projectId: target.project, unpublished: board.unpublished, rejected: board.rejected });
      all.push(...rows.map((r) => ({ repo: repo.github || repo.url, ref: r.task.ref, title: r.task.title, size: r.task.size, state: r.state })));
      if (args.json) continue;
      for (const project of mirror.projects) {
        if (target.project && project.id !== target.project) continue;
        log(`\n${c.bold(project.name || project.id)} ${c.dim(`(${project.id})`)}  ${project.description || ''}`);
        for (const r of rows.filter((x) => x.project.id === project.id)) {
          const tag = { open: c.green('open       '), claimed: c.yellow('claimed    '), done: c.dim('done       '), unpublished: c.dim('unpublished'), stuck: c.red('stuck      ') }[r.state] || c.dim(r.state.padEnd(11));
          log(`  ${tag} ${r.task.ref.padEnd(30)} ${c.dim(`[${r.task.size}]`)} ${r.task.title}`);
        }
      }
      if (rows.some((r) => r.state === 'stuck')) log(c.dim('\n  stuck: reviewers rejected several submissions for this task. A maintainer fixes the task, then runs `swarm reopen <project/task>`.'));
      if (rows.some((r) => r.state === 'unpublished')) log(c.dim('\n  unpublished: the task file is merged but has no log issue yet. A maintainer runs `swarm sync`.'));
      rows.filter((r) => r.state === 'waiting').forEach((r, i) => log(c.dim(`${i ? '' : '\n'}  waiting: ${r.task.ref} is held back until ${r.waitsFor.task} is finished or given up, because both change ${r.waitsFor.path}.`)));
    }
    if (args.json) log(JSON.stringify(all, null, 2));
    else log();
  },

  /**
   * Plan a parallel run: open tasks that cannot change the same file, one per lane. It claims
   * nothing and starts nothing. Each lane is then one `task begin` with SWARM_LANE set, or one lane
   * of a boost.
   */
  async lanes(args) {
    if (args.width !== undefined && !(/^[1-9]\d*$/.test(String(args.width)) && Number(args.width) <= MAX_LANES)) throw new RangeError(`--width must be a whole number, ${MAX_LANES} at most.`);
    const config = loadConfig();
    const tier = checkTier(args.tier ?? config.tier);
    let plan = null;
    for (const target of targets(args, config)) {
      const { mirror, board, repo } = await context(args, { repoSpec: target.repo });
      const base = { repo: repo.github || repo.url, project: target.project || null };
      // Nobody's quota goes into tasks whose results could not be submitted from here.
      const access = await board.access();
      if (!access.ok) {
        plan ??= { ...base, lanes: [], later: [], width: 0, waiting: 0, blocked: true, reason: `Cannot submit from here: ${access.reason}. Start no lane.` };
        continue;
      }
      const claims = await board.claims(mirror.projects);
      const rows = openTasks(mirror.projects, mirror.dir, claims, { projectId: target.project, unpublished: board.unpublished, rejected: board.rejected });
      const waiting = (await board.submissions()).filter((sub) => !target.project || sub.taskRef.split('/')[0] === target.project).length;
      const focus = versionFocus(mirror.projects, rows);
      const next = { ...base, ...planLanes(rows.filter((r) => r.state === 'open' && fitsTier(r, tier)), {
        width: args.width,
        waiting,
        // A lane that still holds a session resumes it, whatever task or repository it is given: it
        // is named first in every plan, so no plan hands its name to another task.
        resuming: busyLanes(repo),
        inFlight: rows.filter((r) => r.state === 'claimed'),
        room: (row) => claimRoom(row.project, claims, mirror.dir),
        draw: (pool) => pickTask(pool, { siblings: rows, focus, tier }),
      }) };
      const starts = next.lanes.some((l) => !l.resume);
      if (!plan || plan.blocked || starts) plan = next;
      if (starts) break;
    }
    plan.limits = { lanes: MAX_LANES, default: DEFAULT_LANES, waiting: MAX_WAITING };
    if (args.json) return log(JSON.stringify(plan, null, 2));
    log(`\n${c.bold(plan.repo)}${plan.project ? c.dim(` (${plan.project})`) : ''}  ${plan.waiting} in review`);
    for (const l of plan.lanes) log(`  ${c.green(l.lane.padEnd(4))} ${l.task.padEnd(34)} ${l.resume ? c.yellow(`unfinished session ${l.session}: finish or abandon it first`) : `${c.dim(`[${l.size}]`)} ${l.title}`}`);
    for (const l of plan.later) log(c.dim(`  later ${l.task.padEnd(33)} ${l.reason}`));
    if (plan.reason) warn(plan.reason);
    else log(c.dim(`\nStart each lane with SWARM_LANE=<lane> and its task: swarm task begin --task <project/task>. With an amount, swarm boost --lanes <n> starts the lanes itself.`));
  },

  async run(args) {
    const ctx = await context(args);
    // A signed-out agent starts nothing. That is this run's result, not a crash: a scheduled run
    // must end with the command that fixes it. `signedOut` is the CLI to sign in to, if any.
    let runner, signedOut = null;
    try {
      runner = await pickRunner(args, ctx.config);
      // One the volunteer named was not asked yet. --force runs it whatever it says.
      const named = args.runner || ctx.config.runner;
      if (named && !args.force && runner.loggedIn && (await runner.loggedIn().catch(() => null)) === false) signedOut = { name: runner.name, fix: runner.loginCommand };
    } catch (err) {
      if (!err.signedOut) throw err;
      [signedOut] = err.signedOut;
    }
    const reserve = Number(args.reserve ?? ctx.config.reserve ?? 0.2);
    const onlyIfExpiringHours = args['only-if-expiring'] != null ? Number(args['only-if-expiring']) : undefined;
    const guard = (rl) => quotaDecision(rl, { reserve, onlyIfExpiringHours, pace: paceOn(args, ctx.config) });
    const tier = checkTier(args.tier ?? ctx.config.tier);

    if (!args.force && !signedOut && runner.name !== 'mock') {
      step('Checking your quota');
      const rl = await runner.probeQuota();
      if (rl) log(c.dim(`  ${describeWindow('5-hour', rl.fiveHour)}; ${describeWindow('weekly', rl.weekly)}`));
      const d = guard(rl);
      if (!d.go) {
        warn(`Not donating now: ${d.reason}. Use --force to override.`);
        return runResult('quota');
      }
    }

    // Work verified on an earlier run that could not be submitted then goes out first.
    const earlier = args['dry-run'] ? [] : (await flushOutbox({ identity: ctx.identity })).submitted;
    const outcomes = [];
    let idle = 'empty';
    // Held work needed no agent and is out. Nothing is claimed or cloned for one that cannot start.
    if (signedOut) {
      const why = { runner: signedOut.name, error: 'signed out', fix: signedOut.fix };
      warn(`Stopping: ${signedOut.name} is signed out on this machine. Run: ${signedOut.fix}`);
      record({ repo: ctx.repo.slug, status: 'failed', runner: signedOut.name, error: why.error, setup: true });
      return { ...runResult('setup', null, why), outcomes, earlierWorkSubmitted: earlier.map(s => runResult('submitted', s.where).pullRequest).filter(Boolean) };
    }

    const maxTasks = Number(args['max-tasks'] ?? 1);
    const total = { ...sessionCounts(), reviewed: 0, costUsd: 0 };
    const tried = new Set(); // a task is tried once per run: a second try would fail the same way
    // Spread work over the chosen projects: start somewhere random, then go round.
    const list = targets(args, ctx.config);
    const start = Math.floor(Math.random() * list.length);
    let stop = false;
    const broken = new Set(); // repositories whose branch a merge broke in this run: no more merges or work there
    for (let i = 0; i < list.length && !stop && total.used < maxTasks; i++) {
      const target = list[(start + i) % list.length];
      if (broken.has(target.repo)) continue;
      const here = i === 0 && list.length === 1 ? ctx : await context(args, { repoSpec: target.repo });
      showShipped(here, target, args);
      // Nobody's quota goes into a task whose result could not be submitted from here.
      const access = args['dry-run'] ? { ok: true } : await here.board.access({ prepare: true });
      if (!access.ok) {
        if (idle !== 'regression') idle = 'blocked';
        warn(`Cannot submit from here: ${access.reason}. No task was started and no quota was spent on one.`);
        continue;
      }
      if (!args['dry-run'] && (await here.board.canPush?.())) {
        // A maintainer's run first clears what is waiting: every open submission is reviewed and
        // merged or closed, and pull requests that are not submissions (a release) are named.
        step(`You maintain ${here.repo.github || here.repo.url}: clearing waiting submissions first`);
        // `--force` on a run skips the quota check; it must never force a merge.
        const done = await maintainPass(here, runner, { ...args, force: false }, { projectId: target.project });
        total.costUsd += done.costUsd;
        total.reviewed += done.reviewed;
        if (done.regression) {
          warn(`Not starting new work: ${here.mirror.branch} is broken after merging ${done.regression}.`);
          broken.add(target.repo);
          idle = 'regression';
          continue;
        }
        const others = await here.board.otherPullRequests?.().catch(() => []);
        for (const pr of others || []) warn(`Waiting for you, not a Swarm submission: #${pr.number} ${pr.title} ${pr.url}`);
      } else if (tier !== 'small') {
        // Every merge waits for another worker's review, and only runs like this one produce them,
        // so a run first reviews one waiting submission. An approval merges code, so a model that
        // calls itself small leaves reviews to the others.
        for (const sub of await here.board.submissions()) {
          const project = here.mirror.projects.find((p) => p.id === sub.taskRef.split('/')[0]);
          if (sub.mine || !project || (target.project && project.id !== target.project) || (await alreadyReviewed(here, sub))) continue;
          const res = await reviewSubmission({ ...here, runner, sub, opts: await runOptions(args, here.config, project) }).catch((err) => (warn(`Review of ${sub.taskRef} failed: ${err.message.split('\n')[0]}`), { status: 'error' }));
          total.costUsd += res.usage?.costUsd || 0;
          if (res.status === 'reviewed' || res.status === 'dry-run') total.reviewed++;
          if (res.status !== 'invalid') break; // an invalid one cost nothing; anything else spent quota
        }
      }
      let first = true;
      while (total.used < maxTasks) {
        // Tasks merged while this run worked are seen: sync again before every task but the first.
        if (!first) Object.assign(here.mirror, await syncMirror(here.repo).catch(() => ({}))); // a failed sync keeps the last view
        first = false;
        const claims = await here.board.claims(here.mirror.projects);
        const rows = openTasks(here.mirror.projects, here.mirror.dir, claims, { projectId: target.project, unpublished: here.board.unpublished, rejected: here.board.rejected });
        const candidates = rows.filter((r) => r.state === 'open' && !atClaimQuota(r.project, claims, here.mirror.dir) && !tried.has(`${target.repo}#${r.task.ref}`) && (!args.task || r.task.ref === args.task || r.task.id === args.task));
        if (!candidates.length) {
          // Nothing queued: the run works on the queue itself, once per repository. It drafts a task
          // from an issue a maintainer stands behind, or tests the project and files what it proves.
          const sole = soleProject(here.mirror, target);
          const mayPlan = !args.task && !args['dry-run'] && !tried.has(`${target.repo}#issues`)
            && canDraft(sole, rows, claims, here.mirror.dir);
          // At the account's limit the planning ends, and so does the run, as after any task below.
          const goOn = (res) => {
            const d = !args.force && res.rateLimit ? guard(res.rateLimit) : { go: true };
            if (!d.go) (warn(`Stopping: ${d.reason}.`), (stop = true));
            return d.go;
          };
          const planned = mayPlan ? (tried.add(`${target.repo}#issues`), await planFromIssues(here, runner, target, args, goOn)) : [];
          if (planned.length) {
            // What the planning left behind is reported last: a drafted task, else a filed finding.
            const found = planned.at(-1).status === 'proposed' ? null : planned.find((r) => r.status === 'found');
            for (const res of found ? [...planned.filter((r) => r !== found), found] : planned) {
              const status = res.setupError ? 'setup' : res.status === 'proposed' || res.status === 'found' ? res.status : 'undrafted';
              outcomes.push({ task: `${sole.id}/${Number.isInteger(res.issue) ? `issue-${res.issue}` : 'found'}`, ...runResult(status, res.where, { runner: runner.name, error: res.setupError, fix: runner.loginCommand, step: res.step }) });
              total.costUsd += res.usage?.costUsd || 0;
            }
            // One slot for the planning, however many issues it took.
            countOutcome(total, outcomes.at(-1).status);
            if (planned.some((r) => r.setupError)) stop = true;
            break;
          }
          warn(args.task ? (total.used ? `Task ${args.task} was already tried in this run.` : `Task ${args.task} is not open in ${target.repo}.`) : `No open tasks in ${target.repo} right now.`);
          break;
        }
        // Prefer the current release, features in progress and smaller tasks.
        // A task named with --task is the volunteer's own choice, whatever the tier.
        const pick = pickTask(candidates, { siblings: rows, focus: versionFocus(here.mirror.projects, rows), tier: args.task ? null : tier });
        if (!pick) {
          warn(`No open task in ${target.repo} fits tier ${tier}.`);
          break;
        }
        const opts = await runOptions(args, here.config, pick.project, pick.task);
        tried.add(`${target.repo}#${pick.task.ref}`);
        const res = await workOn({ ...here, runner, project: pick.project, task: pick.task, opts });
        outcomes.push({ task: pick.task.ref, ...runResult(res.setupError ? 'setup' : res.status, res.submission?.where, { runner: runner.name, error: res.setupError, fix: runner.loginCommand }) });
        total.costUsd += res.usage?.costUsd || 0;
        countOutcome(total, outcomes.at(-1).status);
        if (res.setupError) {
          warn(`Stopping: the agent did not start on this machine (${res.setupError}). No other task is tried.`);
          stop = true;
          break;
        }
        if (args.task) {
          stop = true;
          break;
        }
        if (!args.force && res.rateLimit) {
          const d = guard(res.rateLimit);
          if (!d.go) {
            warn(`Stopping: ${d.reason}.`);
            stop = true;
            break;
          }
        }
      }
    }
    log(`\n${c.bold('Session')}: ${total.reviewed ? `${total.reviewed} reviewed, ` : ''}${total.submitted} submitted, ${total.proposed ? `${total.proposed} proposed, ` : ''}${total.previews ? `${total.previews} dry run${total.previews === 1 ? '' : 's'}, ` : ''}${total.held ? `${total.held} kept for the next run, ` : ''}${total.failed} failed, ${fmtUsd(total.costUsd)} API-equivalent quota used.`);
    const last = outcomes.at(-1) || runResult(idle);
    return { ...last, outcomes, earlierWorkSubmitted: earlier.map(s => runResult('submitted', s.where).pullRequest).filter(Boolean) };
  },

  /**
   * An amount the volunteer picked, or no limit at all, spent now on what they want sooner.
   * Leftover and pacing rules do not apply: the volunteer asked to spend. The provider's own limit
   * still stops it, and is the only thing that stops a boost with no limit (besides running out
   * of tasks, two failed runs in a row, or the job being stopped).
   */
  async boost(args) {
    // Checked before anything else is read, so a typo costs nothing.
    if (args._.length) throw new RangeError('Unexpected boost argument. Use --usd <amount> or --unlimited.');
    checkTier(args.tier);
    const { unlimited, totalUsd } = parseBoostAmount({ usd: args.usd, unlimited: args.unlimited });
    const attempts = Number(args.attempts ?? 2);
    if (!Number.isSafeInteger(attempts) || attempts < 1) throw new RangeError('--attempts must be a positive integer.');
    // --lanes n: up to n tasks side by side. One named task has nothing beside it, so it runs alone.
    const width = args.lanes === undefined ? 1 : /^[1-9]\d*$/.test(String(args.lanes)) ? Number(args.lanes) : NaN;
    if (!(width <= MAX_LANES)) throw new RangeError(`--lanes must be a whole number from 1 to ${MAX_LANES}.`);
    if (SWARM_LANE && width > 1) throw new RangeError('A lane holds one task. Use --lanes without SWARM_LANE.');
    const explicitCap = args['budget-usd'] === undefined ? undefined : checkBoostBudget(Number(args['budget-usd']));
    // One repository per boost: the one named, else the first chosen project.
    const config = loadConfig();
    const perRunCap = explicitCap ?? checkBoostBudget(Number(config.budgetUsd ?? 3));
    const target = targets(args, config)[0];
    const here = await context(args, { repoSpec: target.repo });
    const runner = await pickRunner(args, here.config);
    const where = here.repo.github || here.repo.url;
    // A milestone is named by its id; its tasks are the boost's scope.
    let milestone = null;
    let milestoneTitle = '';
    if (args.milestone) {
      const listOf = (p) => (Array.isArray(p.milestones) ? p.milestones.filter((m) => m && Array.isArray(m.tasks)) : []);
      const owner = here.mirror.projects.find((p) => (!target.project || p.id === target.project) && listOf(p).some((m) => m.id === String(args.milestone)));
      if (!owner) throw new Error(`No milestone "${args.milestone}" in ${where}. \`swarm stats\` lists them.`);
      const m = listOf(owner).find((x) => x.id === String(args.milestone));
      milestone = new Set(m.tasks.map((id) => `${owner.id}/${id}`));
      milestoneTitle = m.title || m.id;
    }
    const scope = args.task ? `task ${args.task}` : milestone ? `${milestoneTitle} in ${where}` : args.feature ? `"${args.feature}" in ${where}` : target.project ? `${where}#${target.project}` : where;
    log(unlimited
      ? `Boost: no limit on ${scope}. This spends your plan quota now, until your plan stops it.`
      : `Boost: up to ${fmtUsd(totalUsd)} on ${scope}. This spends your plan quota now, beyond leftovers.`);

    const total = { spent: 0, submitted: 0, runs: 0, failedInARow: 0 };
    const tasks = []; // what each run came to
    let stop = null; // what ended the boost early: 'blocked', 'plan', 'setup' or 'failures'
    // With --json this is the command's whole output: a wave reads it from each of its lanes.
    const result = () => ({ spentUsd: Math.round(total.spent * 1e4) / 1e4, submitted: total.submitted, runs: total.runs, stop, tasks });
    if (!args['dry-run']) {
      const access = await here.board.access({ prepare: true });
      if (!access.ok) {
        warn(`Cannot submit from here: ${access.reason}. Nothing was spent.`);
        stop = 'blocked';
        return result();
      }
    }
    // A boost promises a dollar amount, so every run must report what it cost.
    if (!['claude', 'mock'].includes(runner.name)) throw new Error(`A boost needs a runner that reports what each run costs. ${runner.name} cost is not measured by the plan, so boosts are Claude-only: use --runner claude.`);
    if (!SWARM_LANE) showShipped(here, target, args);
    const tried = new Set(); // a task is tried once per boost: a second try would fail the same way
    let saidWhy = null; // the last reason given for working on one task when several were asked for
    // A window at 100% stops a boost with no limit before the plan has to refuse a run.
    const usedUp = (rl) => [rl?.fiveHour, rl?.weekly].some((w) => typeof w?.utilization === 'number' && w.utilization >= 1);
    const planStopped = (rl) => rl?.status === 'rejected' || (unlimited && usedUp(rl));
    // A boost with no limit has no run limit either: it runs until the plan or the scope stops it.
    // Stopping the job ends the process, and with it the boost.
    while (unlimited || total.runs < 20) {
      // Tasks merged during the boost count too: sync again before every run but the first.
      if (total.runs) Object.assign(here.mirror, await syncMirror(here.repo).catch(() => ({}))); // a failed sync keeps the last view
      // Each attempt may spend up to the run's budget, so the budget is shared by the attempts:
      // the whole run can never spend more than what is left of the boost.
      const left = nextRunBudget(totalUsd, total.spent, { perRunCap: perRunCap * attempts });
      if (left === null) {
        log(nextRunBudget(totalUsd, total.spent, { minRunUsd: 0.01 }) === null ? 'Boost spent.' : `Stopping: less than ${fmtUsd(BOOST_MIN_USD)} of the boost is left, the least one run starts with.`);
        break;
      }
      const split = unlimited ? { attempts, budgetUsd: perRunCap } : splitRun(left, attempts, perRunCap);
      const fewer = () => split.attempts < attempts && log(`${fmtUsd(left)} left: ${split.attempts} attempt(s) instead of ${attempts}, since each needs at least ${fmtUsd(BOOST_MIN_USD)}.`);
      if (width === 1) fewer();
      // A lane's boost was started by one that has just asked the plan.
      if (runner.name !== 'mock' && !SWARM_LANE) {
        const rl = await runner.probeQuota().catch(() => null);
        if (planStopped(rl)) {
          warn(rl.status === 'rejected' ? 'Stopping: your plan is rate limited right now. The rest of the boost is not spent.' : 'Stopping: a window of your plan is used up.');
          stop = 'plan';
          break;
        }
      }
      const claims = await here.board.claims(here.mirror.projects);
      const rows = openTasks(here.mirror.projects, here.mirror.dir, claims, { projectId: target.project, unpublished: here.board.unpublished, rejected: here.board.rejected });
      const candidates = boostTargets(rows.filter((r) => r.state === 'open' && !atClaimQuota(r.project, claims, here.mirror.dir) && !tried.has(r.task.ref)), { task: args.task, feature: args.feature, milestone });
      if (!candidates.length) {
        warn(total.runs ? 'Nothing else open in this scope.' : `Nothing open in ${scope} right now. Nothing was spent.`);
        break;
      }
      const tier = args.task ? null : checkTier(args.tier ?? here.config.tier);
      const draw = (pool) => pickTask(pool, { siblings: rows, focus: versionFocus(here.mirror.projects, rows), tier });

      if (width > 1 && !args.task) {
        // Side by side: each lane is a boost on one task with its share of what is left, so the
        // wave as a whole cannot spend more than the boost.
        const waiting = (await here.board.submissions()).filter((sub) => !target.project || sub.taskRef.split('/')[0] === target.project).length;
        const plan = planLanes(candidates.filter((r) => fitsTier(r, tier)), {
          width, waiting, draw, resuming: busyLanes(here.repo),
          inFlight: rows.filter((r) => r.state === 'claimed'),
          room: (row) => claimRoom(row.project, claims, here.mirror.dir),
        });
        const fresh = plan.lanes.filter((l) => !l.resume);
        const leftAll = nextRunBudget(totalUsd, total.spent, { perRunCap: Infinity });
        const share = waveShares(leftAll, Math.min(fresh.length, unlimited ? MAX_LANES : 20 - total.runs), { attempts, perRunCap });
        if (share.lanes >= 2) {
          const wave = fresh.slice(0, share.lanes);
          log(`\nSide by side: ${wave.map((l) => `${l.lane} ${l.task}`).join(', ')}${unlimited ? '' : ` (up to ${fmtUsd(share.usd)} each)`}`);
          const pass = [
            ...(unlimited ? ['--unlimited'] : ['--usd', share.usd.toFixed(2)]),
            '--repo', target.repo, '--runner', runner.name, '--attempts', String(attempts), '--budget-usd', String(perRunCap),
            ...['model', 'effort', 'timeout-minutes', 'sandbox'].flatMap((k) => (args[k] === undefined ? [] : [`--${k}`, String(args[k])])),
            ...['dry-run', 'unsafe-no-sandbox'].filter((k) => args[k]).map((k) => `--${k}`),
          ];
          const results = await stoppingWith(() => Promise.all(wave.map((l) => boostLane(l, pass))));
          let through = false;
          for (const [i, r] of results.entries()) {
            const { lane, task } = wave[i];
            total.runs++;
            tried.add(task);
            if (!r) {
              // A lane that died cannot say what it spent. It could not spend more than its share.
              total.spent += share.usd;
              warn(`Lane ${lane} ended without a result. Its whole share (${fmtUsd(share.usd)}) is counted as spent.`);
              tasks.push({ task, lane, status: 'interrupted' });
              continue;
            }
            const ran = r.tasks?.[0];
            total.spent += Number(r.spentUsd) || 0;
            total.submitted += Number(r.submitted) || 0;
            tasks.push({ task, lane, status: ran?.status || 'none', ...(ran?.where ? { where: ran.where } : {}) });
            if (['submitted', 'dry-run', 'held'].includes(ran?.status)) through = true;
            if (r.stop === 'plan' || r.stop === 'setup') stop ??= r.stop;
          }
          if (stop) {
            warn(stop === 'plan' ? 'Stopping: your plan stopped a lane. The rest of the boost is not spent.' : 'Stopping: the agent did not start on this machine. The rest of the boost is not spent.');
            break;
          }
          total.failedInARow = through ? 0 : total.failedInARow + results.length;
          if (total.failedInARow >= 2) {
            warn('Stopping: a whole wave did not get through. The rest of the boost is not spent.');
            stop = 'failures';
            break;
          }
          continue;
        }
        const [kind, why] = MAX_WAITING - waiting < 2 ? ['queue', `${waiting} submissions already wait for review, so more at once would ship nothing sooner`]
          : fresh.length < 2 ? ['files', 'no two open tasks here can run side by side right now']
          : unlimited || 20 - total.runs < 2 ? [null, null]
          : ['amount', `${fmtUsd(leftAll)} is left, and each task side by side needs at least ${fmtUsd(BOOST_MIN_USD)}`];
        if (kind && kind !== saidWhy) step(`One task at a time: ${why}`);
        saidWhy = kind;
        fewer();
      }

      const pick = draw(candidates);
      if (!pick) {
        warn(`Nothing open in this scope fits tier ${tier}.`);
        break;
      }
      const opts = { ...(await runOptions(args, here.config, pick.project, pick.task)), budgetUsd: split.budgetUsd, attempts: split.attempts, boost: true };
      tried.add(pick.task.ref);
      const res = await workOn({ ...here, runner, project: pick.project, task: pick.task, opts });
      total.runs++;
      total.spent += res.usage?.costUsd || 0;
      tasks.push({ task: pick.task.ref, status: res.status, ...(res.submission?.where ? { where: res.submission.where } : {}) });
      if (res.status === 'submitted' || res.status === 'dry-run' || res.status === 'held') {
        if (res.status === 'submitted') total.submitted++;
        total.failedInARow = 0;
      } else total.failedInARow++;
      if (planStopped(res.rateLimit)) {
        warn(res.rateLimit.status === 'rejected' ? 'Stopping: your plan is rate limited right now. The rest of the boost is not spent.' : 'Stopping: a window of your plan is used up.');
        stop = 'plan';
        break;
      }
      if (res.setupError) {
        warn(`Stopping: the agent did not start on this machine (${res.setupError}). The rest of the boost is not spent.`);
        stop = 'setup';
        break;
      }
      if (total.failedInARow >= 2) {
        warn('Stopping: two runs in a row did not get through. The rest of the boost is not spent.');
        stop = 'failures';
        break;
      }
      if (args.task) break;
    }
    log(unlimited
      ? `\nBoost: ${fmtUsd(total.spent)} used, no limit, ${total.submitted} submitted.`
      : `\nBoost: ${fmtUsd(total.spent)} of ${fmtUsd(totalUsd)} used, ${total.submitted} submitted.`);
    return result();
  },

  async history(args) {
    const entries = readHistory(path.join(SWARM_ROOT, 'history.jsonl'));
    if (args.today) return log(dayLine(entries, { fixes: Object.fromEntries(agentNames.map((n) => [n, getRunner(n).loginCommand])) }));
    const summary = summarizeHistory(entries);
    if (args.json) return log(JSON.stringify(summary, null, 2));
    const counts = (s) => `${s.submitted} submitted, ${s.failed} failed${s.blocked ? `, ${s.blocked} blocked` : ''}`;
    log(`${c.bold('Donated')}: ${counts(summary)}, ${fmtUsd(summary.costUsd)} API-equivalent quota used.`);
    for (const [name, r] of Object.entries(summary.byRunner)) log(c.dim(`  ${name}: ${counts(r)}, ${fmtUsd(r.costUsd)}${r.costEstimated ? ' (estimated)' : ''}`));
    if (!entries.length) return log(c.dim('Nothing yet. Try `swarm run`.'));
    log(`\n${c.bold('Most recent')}`);
    for (const e of entries.slice(-10).reverse()) log(`  ${String(e.ts || '').slice(0, 19)}  ${String(e.status === 'failed' && e.setup === true ? 'blocked' : e.status || '?').padEnd(10)} ${e.task || ''} ${c.dim(e.repo || '')}`);
  },

  async sync(args) {
    const ctx = await context(args);
    if (ctx.board.kind !== 'github') return ok('Nothing to sync: on a plain git remote every merged task file is claimable as is.');
    const done = new Map(ctx.mirror.projects.map((p) => [p.id, completedTasks(ctx.mirror.dir, p.id)]));
    if (args['dry-run']) return ok('Dry run. No guide or task issues published.');
    const res = await ctx.board.sync(ctx.mirror.projects, done, { publishGuide: true });
    if (res.guideDeferred) warn('Could not confirm whether a guide was closed. Skipped the guide and synced task logs.');
    if (res.guide) ok(`Published the Swarm protocol guide → ${res.guide}`);
    for (const o of res.opened) ok(`Opened log issue for ${o.ref} → ${o.url}`);
    for (const x of res.closed) ok(`Closed log issue for ${x.ref}`);
    if (!res.opened.length && !res.closed.length) ok('Task issues are up to date.');
  },

  async review(args) {
    const ctx = await context(args);
    const runner = await pickRunner(args, ctx.config);
    let subs = await ctx.board.submissions();
    if (!args['include-mine']) subs = subs.filter((s) => !s.mine);
    if (args.task) subs = subs.filter((s) => s.taskRef === args.task || String(s.id) === String(args.task));
    const todo = [];
    for (const s of subs) {
      if (args.force || !(await alreadyReviewed(ctx, s))) todo.push(s);
    }
    if (!todo.length) return warn('Nothing to review.');
    const max = Number(args['max-tasks'] ?? 1);
    for (const sub of todo.slice(0, max)) {
      const project = ctx.mirror.projects.find((p) => p.id === sub.taskRef.split('/')[0]);
      const opts = await runOptions(args, ctx.config, project);
      await reviewSubmission({ ...ctx, runner, sub, opts });
    }
  },

  async merge(args) {
    const id = args._[0];
    if (!id) throw new Error('Usage: swarm merge <submission id>   (see `swarm review` or the PR number)');
    const ctx = await context(args);
    const sub = (await ctx.board.submissions()).find((s) => String(s.id) === String(id) || s.taskRef === id);
    if (!sub) throw new Error(`No open submission "${id}".`);
    const res = await mergeIfReady(ctx, sub, await mergeOptions(ctx, sub, args));
    if (!res.merged) throw new Error(res.reason);
    if (res.regression) return void (process.exitCode = 1);
    const suggestion = mergeSuggestion(sub.taskRef, args);
    if (suggestion) log(suggestion);
  },

  /**
   * The maintainer's pass, for an agent to run on a schedule: for every open submission,
   * re-test it, review it if it is someone else's (or the maintainer's own, where the project
   * sets review.ownerMayApprove) and not yet reviewed by this worker, and merge it once the
   * project's rules are met. A submission that a maintainer's review rejected is closed, so its
   * task is offered again.
   */
  async maintain(args) {
    const ctx = await context(args);
    const runner = await pickRunner(args, ctx.config);
    await maintainPass(ctx, runner, args);
  },

  /**
   * The step after a merge. Run in a checkout of the default branch (CI does, when its checks
   * fail there): exits 3 when the submission merged at --head broke checks that passed before it.
   */
  async recover(args) {
    const root = path.resolve(args.cwd || process.cwd());
    const head = (await git(root, ['rev-parse', '--verify', `${args.head || 'HEAD'}^{commit}`])).trim();
    const parents = (await git(root, ['rev-list', '--parents', '-n', '1', head])).trim().split(' ').slice(1);
    if (!parents.length) return ok('The first commit has nothing before it to compare with.');
    const added = (await git(root, ['diff', '--name-only', '--no-renames', '--diff-filter=A', parents[0], head, '--', '.swarm/receipts'])).split('\n').filter(Boolean);
    const verifyAt = async (commit, refs, own) => {
      const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-recover-')), 'tree');
      try {
        await git(root, ['worktree', 'add', '--detach', dir, commit]);
        const projects = loadProjects(dir).filter((p) => refs.some((r) => r.startsWith(`${p.id}/`)));
        // Nothing to compare with is not a pass: a commit is blamed only for breaking checks that ran before it.
        if (!own && !projects.length) return { ok: false, failure: 'The project did not exist before this commit.' };
        for (const project of projects) {
          const verify = own ? refs.flatMap((r) => findTask([project], r)?.task.verify || []) : [];
          const sandbox = await pickSandbox({ requested: args['unsafe-no-sandbox'] ? 'none' : args.sandbox || 'auto', project });
          step(`${project.id} at ${commit.slice(0, 12)}: verifying in ${sandbox} sandbox`);
          const v = await runVerify(project, { verify }, { workDir: dir, sandbox, onStep: (s) => step(`  ${s.name}: ${c.dim(s.run)}`) });
          if (!v.ok) return { ok: false, failure: describeFailure(v) };
        }
        return { ok: true };
      } finally {
        await git(root, ['worktree', 'remove', '--force', dir]).catch(() => {});
        fs.rmSync(path.dirname(dir), { recursive: true, force: true });
      }
    };
    const res = await recheck({ added, head, parent: parents[0], verifyAt });
    const names = res.tasks.join(', ');
    if (res.verdict === 'not-a-submission') return ok(`${head.slice(0, 12)} merged no Swarm submission. There is no task to give back.`);
    if (res.verdict === 'passing') return ok(`${names}: the checks pass at ${head.slice(0, 12)}.`);
    if (res.verdict === 'already-failing') {
      return warn(`The checks fail at ${head.slice(0, 12)}, and they failed before ${names} was merged too. Not blamed on this merge: fix the earlier failure first.\n${res.failure}`);
    }
    fail(`${names}: the checks passed before this merge and fail after it.\n${res.failure}`);
    log(`\nTo give the task back, revert the merge. That removes the receipt, so the task opens again:\n  git revert ${parents.length > 1 ? '-m 1 ' : ''}${head}`);
    process.exitCode = 3;
  },

  /** Maintainers: offer a task again after rejected submissions parked it. */
  async reopen(args) {
    const ref = args._[0];
    if (!ref) throw new Error('Usage: swarm reopen <project/task>');
    const ctx = await context(args);
    const found = findTask(ctx.mirror.projects, ref);
    if (!found) throw new Error(`No task "${ref}" in this repository.`);
    await ctx.board.reopen(found.task);
    ok(`Reopened ${found.task.ref}. Earlier rejections no longer count against it.`);
  },

  async lint(args) {
    const root = process.cwd();
    const problems = lintRepo(root);
    for (const p of problems) log(`${p.file}: ${p.problem}`);
    const warnings = [...lapsedRuleWarnings(root), ...unplannedTaskWarnings(root), ...overlapWarnings(root)];
    if (args['ask-agent']) {
      const runner = await pickRunner(args, loadConfig());
      warnings.push(...(await agentOverlapWarnings(root, runner, {
        taskRef: args.task,
        model: args.model,
        budgetUsd: Number(args['budget-usd'] ?? 0.5),
        maxTasks: Number(args['max-tasks'] ?? 10),
        timeoutMs: Number(args['timeout-minutes'] ?? 10) * 60_000,
        onTask: (t) => step(`Agent ${c.bold(runner.name)} checking ${t.ref}`),
      })));
    }
    // Warnings are heuristics: shown, but never fail the check.
    for (const w of warnings) warn(`${w.file}: ${w.problem}`);
    if (problems.length) {
      process.exitCode = 1;
      return;
    }
    ok('swarm lint: OK');
  },

  async verify(args) {
    const root = process.cwd();
    const projects = loadProjects(root);
    if (!projects.length) throw new Error('No .swarm/projects here.');
    let failed = false;
    for (const project of projects) {
      if (args.project && project.id !== args.project) continue;
      const task = args.task ? findTask([project], args.task)?.task : { verify: [] };
      if (!task) continue;
      const sandbox = await pickSandbox({ requested: args['unsafe-no-sandbox'] ? 'none' : args.sandbox || 'auto', project });
      step(`${project.id}: verifying in ${sandbox} sandbox`);
      const v = await runVerify(project, task, { workDir: root, sandbox, onStep: (s) => step(`  ${s.name}: ${c.dim(s.run)}`) });
      if (v.ok) ok(`${project.id}: ${v.results.length} step(s) passed`);
      else {
        failed = true;
        fail(`${project.id}: ${describeFailure(v)}`);
      }
    }
    if (failed) process.exitCode = 1;
  },

  async practices(args) {
    if (!args.base || args._.length || Object.keys(args).some(k => !['_', 'base', 'head', 'cwd', 'json'].includes(k))) {
      throw new Error('Usage: swarm practices --base <sha> [--head <sha>] [--cwd <checkout>] [--json]');
    }
    const cwd = path.resolve(args.cwd || '.');
    const resolve = async ref => (await git(cwd, ['rev-parse', '--verify', '--end-of-options', ref + '^{commit}'])).trim();
    const head = await resolve(args.head ?? 'HEAD');
    const base = (await git(cwd, ['merge-base', await resolve(args.base), head])).trim();
    const check = await checkSubmission(cwd, { base, head, projects: await loadProjectsAt(cwd, base) });
    if (!check.ok) {
      const findings = check.problems.map(message => ({ level: 'fail', code: 'invalid-submission', message }));
      return printPractices(null, findings, args.json);
    }
    const { findings } = await practiceReport(cwd, { base, work: check.work, task: check.task }, fetchRegistry);
    printPractices(check.task.ref, findings, args.json);
  },

  // Run by the swarm-review workflow in a checkout of the default branch, never of a pull request.
  async 'review-status'(args) {
    await reviewStatus(args._[0], path.resolve(args.cwd || '.'));
  },

  async ci(args) {
    const cwd = path.resolve(args.cwd || '.');
    if (!args.base) throw new Error('Usage: swarm ci --base <sha> [--cwd <checkout>] [--title <pr title>] [--registry public|off]');
    if (!['off', 'public'].includes(args.registry ?? 'off')) throw new Error('Use --registry public or off.');
    const lookup = args.registry === 'public' ? fetchRegistry : undefined;
    const sandbox = await pickSandbox({ requested: args['unsafe-no-sandbox'] ? 'none' : args.sandbox || 'auto' });
    const base = (await git(cwd, ['merge-base', args.base, 'HEAD'])).trim();
    const projects = await loadProjectsAt(cwd, base);
    // A receipt is credit. A change that adds or edits one is checked as a submission, whatever its
    // title says: the title is the contributor's to write. Removing one stays an ordinary change.
    // Names are read with -z, where git quotes none, over the whole tree, so no pathspec decides what
    // is seen, and folded before they are matched: a Mac or Windows checkout opens `.Swarm/Receipts`,
    // and a Mac `.swarm/receipt\u017f`, as the same folder. `.swarm` itself counts, because a link put
    // in its place moves the folder out of this diff.
    // shortcut: Windows short names such as RECEIP~1 are not folded, add them if Windows checkouts read the ledger.
    const folded = (name) => name.normalize('NFKD').replace(/[\p{M}\p{Default_Ignorable_Code_Point}]/gu, '').toLowerCase();
    const changed = (await git(cwd, ['diff', '--name-status', '--no-renames', '-z', base, 'HEAD'], { maxBuffer: 64 * 1024 * 1024 })).split('\0');
    const credit = changed.filter((name, i) => i % 2 && changed[i - 1] !== 'D' && /^\.swarm(\/receipts(\/|$)|$)/.test(folded(name)));
    const titled = /^\[swarm\] /.test(args.title || '');
    const isSwarm = titled || credit.length > 0;

    if (!isSwarm) {
      // Ordinary pull request from a human: run every project's verify steps on the head.
      step('Not a swarm submission: running project verify steps on the head commit');
      if (lookup) {
        // Human changes do not have a task allow-list. Still check changed npm declarations.
        const { findings } = await practiceReport(cwd, { base, work: 'HEAD', task: { dependencies: true } }, lookup);
        const dependencies = findings.filter(f => f.code !== 'untested-change');
        if (dependencies.length) printPractices(null, dependencies, false);
        if (dependencies.some(f => f.level === 'fail')) return;
      }
      const candidates = loadProjects(cwd);
      const changed = changedContract(projects, candidates);
      if (changed) throw new Error(changed);
      for (const project of candidates) {
        const v = await runVerify(project, { verify: [] }, { workDir: cwd, sandbox, onStep: (s) => step(`  ${project.id} / ${s.name}`) });
        if (!v.ok) {
          fail(describeFailure(v));
          process.exitCode = 1;
          return;
        }
      }
      return ok('Project verify steps passed');
    }

    if (!titled) step(`This change adds or edits a receipt (${credit[0]}), so it is checked as a Swarm submission`);
    const check = await checkSubmission(cwd, { base, head: 'HEAD', projects });
    if (!check.ok) {
      fail(`Submission rejected:\n${check.problems.map((p) => `  - ${p}`).join('\n')}`);
      process.exitCode = 1;
      return;
    }
    const current = (await loadProjectsAt(cwd, args.base)).find(p => p.id === check.project.id);
    if (check.project.retainAcceptedChecks === true || current?.retainAcceptedChecks === true) {
      throw new Error('Retained acceptance is local-Git-only until this CI can verify and bind the exact merge-queue tree.');
    }
    ok(`Structure, signature and policy OK: ${check.project.id}/${check.task.id} by worker ${check.receipt.signer.id}`);
    // Before any of the submission's code runs: in CI it runs unsandboxed and could change what git shows.
    const { findings } = await practiceReport(cwd, { base, work: check.work, task: check.task }, lookup);
    printPractices(check.task.ref, findings, false);
    if (findings.some(f => f.level === 'fail')) return;
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-ci-'));
    await git(cwd, ['worktree', 'add', '--quiet', '--detach', tmp, check.work]);
    try {
      const v = await runVerify(check.project, check.task, { workDir: tmp, sandbox, onStep: (s) => step(`  ${s.name}: ${c.dim(s.run)}`) });
      if (!v.ok) {
        fail(`Verification failed:\n${describeFailure(v)}`);
        process.exitCode = 1;
        return;
      }
      ok(`Verified from the base branch's rules: ${v.results.map((r) => r.name).join(', ')}`);
    } finally {
      await run('git', ['worktree', 'remove', '--force', tmp], { cwd });
    }
  },

  async ledger(args) {
    const root = args.cwd ? path.resolve(args.cwd) : fs.existsSync(path.join(process.cwd(), '.swarm')) && !args.repo ? process.cwd() : (await context(args, { needsIdentity: false })).mirror.dir;
    const receipts = filterReceipts(readLedger(root), { since: args.since, until: args.until });
    const board = leaderboard(receipts);
    if (args.out) {
      writeJson(path.resolve(args.out), board);
      return ok(`Wrote ${args.out}`);
    }
    if (args.markdown) {
      process.stdout.write(ledgerMarkdown(board));
      return;
    }
    if (args.json) return log(JSON.stringify(board, null, 2));
    log(renderLeaderboard(board));
    let identity;
    try { identity = loadIdentity(); } catch { return; } // An unreadable local key should not break the public ledger.
    const note = personalLedgerNote(receipts, identity?.id);
    if (note) log('\n' + note);
  },

  /** A README badge with the ledger's totals, as one SVG. */
  async badge(args) {
    // stdout carries the SVG and nothing else.
    if (!args.out) setProgressSink((line) => process.stderr.write(line + '\n'));
    const root = args.cwd ? path.resolve(args.cwd) : fs.existsSync(path.join(process.cwd(), '.swarm')) && !args.repo ? process.cwd() : (await context(args, { needsIdentity: false })).mirror.dir;
    const { tasks, workers } = leaderboard(readLedger(root)).totals;
    const svg = badgeSvg({ tasks, workers });
    if (args.out) {
      fs.writeFileSync(path.resolve(args.out), svg + '\n');
      return ok(`Wrote ${args.out}`);
    }
    log(svg);
  },

  async 'release-notes'(args) {
    if (args._.length !== 2) throw new Error('Use swarm release-notes <project> <milestone>.');
    const [project, version] = args._;
    setProgressSink((line) => process.stderr.write(line + '\n'));
    const root = args.cwd ? path.resolve(args.cwd) : fs.existsSync(path.join(process.cwd(), '.swarm')) && !args.repo ? process.cwd() : (await context(args, { needsIdentity: false })).mirror.dir;
    const receipts = readLedger(root);
    const summary = projectSummaries(root, receipts).find(p => p.id === project);
    if (!summary) throw new Error(`Unknown project "${project}".`);
    const milestone = summary.milestones.find(m => m.id === version);
    if (!milestone) throw new Error(`Unknown milestone "${version}" in ${project}.`);
    process.stdout.write(milestoneNotes(milestone, receipts));
  },

  /** One day's heartbeat in Markdown: what merged in the last 24 hours, by project and version. */
  async digest(args) {
    if (!args.out) setProgressSink((line) => process.stderr.write(line + '\n'));
    const root = args.cwd ? path.resolve(args.cwd) : fs.existsSync(path.join(process.cwd(), '.swarm')) && !args.repo ? process.cwd() : (await context(args, { needsIdentity: false })).mirror.dir;
    const receipts = readLedger(root).filter((r) => r.valid && r.kind === 'receipt');
    const text = dailyDigest({ receipts, projects: loadProjects(root) });
    if (args.out) {
      fs.writeFileSync(path.resolve(args.out), text);
      return ok(`Wrote ${args.out}`);
    }
    process.stdout.write(text);
  },

  async forecast(args) {
    if (!args.backtest) throw new Error('Usage: swarm forecast --backtest [--cwd <path>] [--project <id>] [--json]');
    const local = args.cwd || (!args.repo && !process.env.SWARM_REPO && fs.existsSync('.swarm/projects'));
    const root = local ? path.resolve(args.cwd || '.') : (await context(args, { needsIdentity: false })).mirror.dir;
    const projects = loadProjects(root).filter((p) => !args.project || p.id === args.project);
    if (!projects.length) throw new Error(args.project ? `Unknown project: ${args.project}` : 'No Swarm projects found.');
    const receipts = readLedger(root);
    const now = new Date();
    const reports = projects.map((p) => backtest(p, { history: receiptHistory(p, receipts, now), now }));
    const note = 'Replay uses current milestone scope and receipt times as proxies for merges. Historical claims and reviews are unavailable. Treat samples below 30 milestones as preliminary.';
    if (args.json) return log(JSON.stringify({ note, reports }, null, 2));
    log(note);
    for (const r of reports) {
      const score = r.total ? `${r.hits}/${r.total} (${Math.round(100 * r.coverage)}%) · median absolute error ${r.medianAbsoluteErrorHours.toFixed(1)}h` : 'insufficient history';
      log(`${r.project} · 85% deadline met: ${score} · ${r.skipped} skipped, ${r.incomplete} incomplete`);
    }
  },

  /** Static data for the project page: projects, task states, milestones and the ledger, from a checkout. */
  async 'site-data'(args) {
    const root = path.resolve(args.cwd || '.');
    const receipts = readLedger(root);
    const board = leaderboard(receipts);
    const local = projectSummaries(root, receipts);
    const projects = args.cwd || !fs.existsSync(path.join(root, 'src/registry.json')) ? local
      : await buildCatalog(registryFile(), local);
    const data = { ...board, impact: receiptImpact(receipts), projects, fame: hallOfFame(board) };
    if (args.out) {
      writeJson(path.resolve(args.out), data);
      return ok(`Wrote ${args.out}`);
    }
    log(JSON.stringify(data, null, 2));
  },

  async project(args) {
    setProgressSink(line => process.stderr.write(line + '\n'));
    const target = targets(args, loadConfig())[0];
    const view = await gatherProject({ ...target, ...(args.cwd ? { repo: args.repo, cwd: path.resolve(args.cwd) } : {}), task: args.task });
    if (args.html) {
      fs.writeFileSync(path.resolve(args.html), projectHtml(view));
      return ok(`Wrote ${path.resolve(args.html)}`);
    }
    log(args.json ? JSON.stringify(view) : view.text);
  },

  /** Progress bars for the projects you chose, where you stand, and what the swarm did this week. */
  async stats(args) {
    if (!args.cwd) setProgressSink((line) => process.stderr.write(line + '\n'));
    const stats = await gatherStats({ args });
    if (args.html) {
      fs.writeFileSync(path.resolve(args.html), statsHtml(stats));
      return ok(`Wrote ${path.resolve(args.html)}`);
    }
    if (args.models) return log(args.json ? JSON.stringify(stats.models, null, 2) : renderScorecard(stats.models));
    log(args.json ? JSON.stringify(stats, null, 2) : renderStats(stats));
  },

  /** Print a task file skeleton. Only prints; never writes into .swarm. */
  async 'new-task'(args) {
    const paths = args.paths === undefined ? [] : String(args.paths).split(',').map((p) => p.trim()).filter(Boolean);
    const verify = args.verify === undefined ? [] : [String(args.verify)];
    log(taskTemplate({ title: args.title, size: args.size, scope: args.scope, paths, verify, outcome: args.outcome, feature: args.feature }).trimEnd());
  },

  /** Print a timer that runs `swarm run --only-if-expiring` hourly. Only prints; installs nothing. */
  async schedule(args) {
    const s = scheduleSnippet({
      platform: process.platform,
      nodePath: process.execPath,
      // The launcher this process was started with: bin/ in a checkout, cli/ in the plugin's copy
      // or in a staged release, where the launcher (bin/swarm.mjs) puts its own path here.
      // shortcut: a plugin's own folder moves when the app reinstalls it; print a path under the Swarm home once releases are always staged.
      binPath: process.argv[1],
      hours: args.hours,
      maxTasks: args['max-tasks'],
      envPath: process.env.PATH,
    });
    process.stdout.write(s.text.endsWith('\n') ? s.text : s.text + '\n');
    log(c.dim(`\n${s.installHint}`));
  },

  /** MCP connector over stdio. Loaded lazily: the server imports this module. */
  async mcp() {
    const { serve } = await import('./mcp.mjs');
    await serve();
  },

  async help() {
    log(HELP);
  },

  async version() {
    log(PKG.version);
  },
};

export async function main(argv) {
  const args = parseArgs(argv);
  const name = args.help ? 'help' : args._.shift() || 'help';
  // With --json, stdout carries the JSON document and nothing else.
  if (args.json) setProgressSink((line) => process.stderr.write(line + '\n'));
  const cmd = commands[name];
  if (!cmd) {
    fail(`Unknown command "${name}".`);
    log(HELP);
    process.exitCode = 2;
    return;
  }
  if (name !== 'run' || args['dry-run']) return void (await dispatch(name, cmd, args));
  // Every run leaves a mark, whatever it did; one that stopped on an error has no result and fails as before.
  let status = 'error';
  try {
    status = (await dispatch(name, cmd, args))?.status || 'error';
  } finally {
    writeLastRun({ repo: runSlug(args), status });
  }
}

/** The slug a run's history lines name: the repository it was started for. Null when it cannot be told. */
function runSlug(args) {
  try {
    return resolveRepo(targets(args, loadConfig())[0].repo).slug;
  } catch {
    return null;
  }
}

async function dispatch(name, cmd, args) {
  // A lane holds one writing worker. A name Swarm cannot use must stop here: falling back to the
  // shared directory would put two workers in one checkout.
  if (process.env.SWARM_LANE && name !== 'help') {
    if (!SWARM_LANE) throw new Error('SWARM_LANE must be a short name of lowercase letters, digits and dashes, such as w1.');
    // A leftover run asks once whether the plan has quota to spare, for one task. Lanes start
    // together, so each would get the same answer and the reserve would be passed once per lane.
    if (name === 'run') throw new Error('A leftover run does one task at a time: it checks your reserve once, for one task. Run it without SWARM_LANE. For several side by side, name an amount: `swarm boost --lanes <n>`.');
    // A lane is given its task. Left to pick one, two lanes could take the same task, or two that
    // change the same file. A boost starts its own lanes (--lanes), each a boost on one task.
    if (name === 'boost' && typeof args.task !== 'string') throw new Error('In a lane a boost works on one task: add --task <project/task>. For several side by side, run `swarm boost --lanes <n>` without SWARM_LANE.');
    if (name === 'task' && args._[0] === 'begin' && typeof args.task !== 'string') throw new Error('A lane is given its task: add --task <project/task>, as `swarm lanes` lists it.');
    if (!['task', 'boost'].includes(name)) throw new Error(`A lane only writes: SWARM_LANE works with \`swarm task\`. Run \`swarm ${name}\` without it.`);
  }
  if ((name === 'run' || name === 'boost') && args.json) {
    const restore = setLogSink(line => process.stderr.write(line + '\n'));
    try {
      const result = await cmd(args);
      process.stdout.write(JSON.stringify(result) + '\n');
      return result;
    } finally {
      setLogSink(restore);
    }
  }
  return cmd(args);
}
