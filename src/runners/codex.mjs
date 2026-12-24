// Runs the official OpenAI Codex CLI headlessly, under the volunteer's own login.
// Codex applies its own OS sandbox, set by a permission profile (permissionProfile below): outside
// the home directory it reads like Swarm's verify sandbox; inside it, only the work directory, the
// run's own temp directory and the toolchain. It writes only those two directories and has no network.
//
// Unlike the Claude runner, which gets file tools only, Codex reads and edits through a shell
// inside that sandbox. The prompt tells it not to run the project's code; nothing but Codex's
// sandbox enforces that. Quota is a recent local estimate.
import fs from 'node:fs';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { SWARM_HOME, ensureDir, run, keepTail, removeTree } from '../util.mjs';
import { readCodexQuota } from '../quota-codex.mjs';
import { readAccountQuota } from '../codex-limits.mjs';
import { codexModel } from '../report.mjs';
import { real, toolchainDirs } from '../sandbox.mjs';

export const name = 'codex';
/** Tells the prompt builder this agent works through a shell rather than file tools. */
export const hasShell = true;

/** The first Codex whose permission profiles take `:workspace_roots` (openai/codex#22610), which permissionProfile needs. */
export const MIN_VERSION = '0.131.0';

/** Why this Codex cannot be used, from its `codex --version` output, or null. */
export function versionProblem(versionText) {
  const m = /(\d+)\.(\d+)\.(\d+)/.exec(String(versionText ?? ''));
  const need = MIN_VERSION.split('.').map(Number);
  const older = !m || m.slice(1).map(Number).reduce((cmp, n, i) => cmp || n - need[i], 0) < 0;
  return older ? `Update Codex to ${MIN_VERSION} or later${m ? ` (this is ${m[0]})` : ''}: older versions cannot keep the agent from reading your files outside the task.` : null;
}

/** The installed Codex version, like "0.169.1", or null. */
export async function installedVersion() {
  const res = await run('codex', ['--version'], { timeoutMs: 10_000 }).catch(() => null);
  return (res?.code === 0 && /\d+\.\d+\.\d+(?:-[\w.]+)?/.exec(res.stdout)?.[0]) || null;
}

export async function checkVersion() {
  return versionProblem(await installedVersion());
}

/**
 * Codex's permission profile, as a `-c` override. The built-in sandboxes read the whole disk, so
 * they are not used. The home directory, /tmp and the user's own temp folders are closed. Codex
 * rules name whole subtrees, and denying a directory breaks every lookup of a path under it
 * (node's realpath, for one), so where the clone, `tmpDir` or the toolchain lies inside one, each
 * entry beside that path is denied by name instead: one created during the run stays readable.
 * A directory on that path that cannot be listed is refused rather than left open. The clone's
 * .git stays read-only: Swarm runs git there afterwards, outside any sandbox.
 */
export function permissionProfile({ cwd, tmpDir, readOnly = false, home = os.homedir(), binDirs = (process.env.PATH || '').split(path.delimiter), readDirs = [...toolchainDirs(home), ...(process.platform === 'linux' ? codexInstall(binDirs, home) : [])], tmpRoots = userTmpRoots() }) {
  const keep = [cwd, tmpDir, ...readDirs].map(real);
  const onPath = (p) => keep.some((k) => k === p || k.startsWith(p + path.sep));
  const rules = { ':root': 'read' };
  const denyBeside = (dir) => {
    let names;
    try {
      names = fs.readdirSync(dir);
    } catch (err) {
      throw new Error(`Cannot list ${dir} (${err.code || err.message}), so the agent could not be kept out of the rest of it. Make it readable, or set SWARM_HOME elsewhere.`);
    }
    for (const n of names) {
      const p = path.join(dir, n);
      if (!onPath(p)) rules[p] = 'none';
      else if (!keep.includes(p)) denyBeside(p);
    }
  };
  for (const root of new Set([home, ...tmpRoots].map(real))) {
    if (onPath(root)) denyBeside(root);
    else rules[root] = 'none';
  }
  // A global npmrc can hold registry tokens: one per prefix whose bin is on PATH, and the toolchain's.
  for (const prefix of [...readDirs, ...binDirs.filter((d) => path.basename(d) === 'bin').map((d) => path.dirname(d))]) {
    rules[path.join(real(prefix), 'etc', 'npmrc')] = 'none';
  }
  rules[real(tmpDir)] = 'write';
  rules[':workspace_roots'] = readOnly ? 'read' : { '.': 'write', '.git': 'read', '.codex': 'read', '.agents': 'read' };
  const toml = (o) => `{${Object.entries(o).map(([k, v]) => `${JSON.stringify(k)}=${typeof v === 'string' ? JSON.stringify(v) : toml(v)}`).join(', ')}}`;
  const profile = `permissions.swarm.filesystem=${toml(rules)}`;
  // One command-line argument: Linux takes at most 128 KiB. A work directory inside $TMPDIR has thousands of neighbours.
  if (Buffer.byteLength(profile) > 100_000) {
    throw new Error(`Too many files beside the work directory to close them to the agent one by one (${Object.keys(rules).length}). Remove old work directories in ${path.dirname(cwd)}, or move SWARM_HOME (now ${SWARM_HOME}) to a folder with fewer files around it.`);
  }
  return profile;
}

/** Folders under home that hold sign-ins and keys: a Codex install inside one is not opened. */
const SECRET_DIRS = ['.codex', '.ssh', '.gnupg', '.config', '.local/share', '.swarm', '.hermes', 'Library'];

/**
 * Where the Codex CLI on PATH is installed. On Linux its sandbox helper runs the Codex binary
 * inside the sandbox, so an install under the home directory (npm's ~/.npm-global, for one)
 * must stay readable or no command starts. Not when that would open home itself, a folder right
 * in it, or one holding secrets: then nothing is opened, and the sandbox check refuses the run.
 */
export function codexInstall(binDirs, home = os.homedir()) {
  const bin = binDirs.map((d) => d && path.join(d, 'codex')).find((b) => b && fs.existsSync(b));
  if (!bin) return [];
  const target = real(bin); // npm: <pkg>/bin/codex.js, with the native binary under <pkg>/node_modules
  const dir = target.endsWith('.js') ? path.dirname(path.dirname(target)) : path.dirname(target);
  const h = real(home);
  const within = (a, b) => a === b || a.startsWith(b + path.sep);
  const secrets = [...SECRET_DIRS.map((s) => real(path.join(h, s))), ...(process.env.CODEX_HOME ? [real(process.env.CODEX_HOME)] : [])];
  if (within(h, dir) || path.dirname(dir) === h || secrets.some((s) => within(dir, s) || within(s, dir))) return [];
  return [dir];
}

/**
 * /tmp, and on macOS the user's own folder that holds $TMPDIR (T) and its siblings (C, 0). Asked
 * of the system too: with TMPDIR unset, os.tmpdir() is /tmp and would not name that folder.
 */
export function userTmpRoots() {
  const dirs = ['/tmp', os.tmpdir()];
  if (process.platform === 'darwin' && !process.env.TMPDIR) dirs.push(spawnSync('getconf', ['DARWIN_USER_TEMP_DIR'], { encoding: 'utf8' }).stdout?.trim() || '/tmp');
  return [...new Set(dirs.map(real).map((t) => (t.startsWith('/private/var/folders/') && path.basename(t) === 'T' ? path.dirname(t) : t)))];
}

// What the agent's process gets from Swarm's environment: the shell basics, node's, and Codex's
// own sign-in and network settings. Nothing else, so a volunteer's DATABASE_URL or *_PASSWORD stays
// out. Of these, buildArgs keeps names with PROXY, KEY, SECRET or TOKEN from the agent's shell.
const PASSED_ENV = /^(PATH|HOME|USER|LOGNAME|SHELL|LANG|LC_[A-Z]+|TERM|NODE_(EXTRA_CA_CERTS|OPTIONS|PATH)|CODEX_(HOME|API_KEY|ACCESS_TOKEN|CA_CERTIFICATE|SQLITE_HOME)|OPENAI_(API_KEY|BASE_URL|ORG_ID|ORGANIZATION|PROJECT)|SSL_CERT_(FILE|DIR)|(HTTPS?|ALL|NO)_PROXY|(https?|all|no)_proxy)$/;

export function agentEnv(tmpDir, base = process.env) {
  const env = Object.fromEntries(Object.entries(base).filter(([k]) => PASSED_ENV.test(k)));
  // Git gets no global config: the user's own is not readable in the sandbox.
  return { ...env, TMPDIR: tmpDir, TMP: tmpDir, TEMP: tmpDir, GIT_CONFIG_GLOBAL: '/dev/null' };
}

/**
 * Why Codex's sandbox does not start here with this profile, or null. No model call. Where Linux
 * keeps unprivileged user namespaces from bubblewrap (Ubuntu 24.04 by default) every command the
 * agent runs would fail, so no quota is spent on it.
 */
export async function sandboxProblem(cwd, args, env) {
  const config = args.flatMap((a, i) => (args[i - 1] === '-c' ? ['-c', a] : []));
  const res = await run('codex', ['sandbox', '-P', 'swarm', '-C', cwd, ...config, '--', '/bin/sh', '-c', 'true'], { cwd, env, timeoutMs: 30_000 }).catch((err) => ({ code: 1, stderr: err.message }));
  if (res.code === 0 || /unexpected argument '-P'/.test(res.stderr)) return null; // shortcut: a Codex before `sandbox -P` is not checked here
  const why = String(res.stderr || res.stdout || `exit ${res.code}`).trim().split('\n').pop().slice(0, 300);
  const hint = /namespace|RTM_NEWADDR|loopback/.test(why) ? ' Codex sandboxes commands with bubblewrap, which needs unprivileged user namespaces, and this system does not allow them. On Ubuntu 23.10 and later, allow them with `sudo sysctl kernel.apparmor_restrict_unprivileged_userns=0` (or an AppArmor profile for bwrap). In a Docker container, run Swarm on the host instead: Docker\'s default seccomp profile blocks them (`--security-opt seccomp=unconfined`), and the host\'s setting still applies.' : '';
  return `Codex's sandbox does not start on this machine, so no task is run with it (${why}).${hint}`;
}

export function buildArgs({ cwd, tmpDir, model, readOnly = false }) {
  const args = ['exec', '--json', '-c', 'default_permissions="swarm"', '-c', permissionProfile({ cwd, tmpDir, readOnly }), '--skip-git-repo-check', '--ignore-user-config', '-C', cwd];
  // Codex needs its sign-in and proxy settings; the agent's shell, which has no network, needs none
  // of them, and a proxy URL can carry a password. Patterns ignore case. Spelled out: `codex
  // sandbox` showed *KEY* names reaching the shell without them.
  args.push('-c', 'shell_environment_policy.exclude=["*PROXY*","*KEY*","*SECRET*","*TOKEN*"]');
  // No web search and no ChatGPT apps: the task is done from the repository alone.
  args.push('-c', 'web_search="disabled"', '--disable', 'apps');
  if (model) args.push('--model', model);
  args.push('-'); // read the prompt from stdin
  return args;
}

// USD per million tokens [input, cached input, output], standard tier, from
// https://developers.openai.com/api/docs/pricing, read 2026-12-12. Short-context (<=272K input)
// prices; long-context and cache-write prices are higher, so long runs are underestimated.
// shortcut: prices change and models come and go; update this table when OpenAI's page does.
export const PRICES = {
  'gpt-6-astra': [10, 1, 50],
  'gpt-6.2-astra': [8, 0.4, 40],
  'gpt-6.3-astra': [8, 0.4, 40],
  'gpt-6-sol': [2, 0.2, 10],
  'gpt-6.1-sol': [2, 0.1, 10],
  'gpt-6.2-sol': [2, 0.1, 10],
  'gpt-6.1-terra': [1, 0.05, 5],
  'gpt-6-luna': [0.1, 0.01, 0.5],
  'gpt-5.6-sol': [5, 0.5, 30],
  'gpt-5.6-terra': [2, 0.2, 12],
  'gpt-5.6-luna': [0.2, 0.02, 1.2],
  'gpt-5.5': [5, 0.5, 30],
  'gpt-5.4': [2.5, 0.25, 15],
  'gpt-5.4-mini': [0.75, 0.075, 4.5],
  'gpt-5.4-nano': [0.2, 0.02, 1.25],
  'gpt-5.3-codex': [1.75, 0.175, 14],
  'gpt-5.2': [1.75, 0.175, 14],
  'gpt-5.1': [1.25, 0.125, 10],
};

/**
 * Codex reports tokens, not dollars: estimate from the table. `input` includes `cached`, as in
 * OpenAI's usage. A model not in the table gets a null cost rather than a guess.
 */
export function estimateCost(model, { input = 0, cached = 0, output = 0 } = {}) {
  const key = String(model || '').toLowerCase();
  const price = Object.hasOwn(PRICES, key) && PRICES[key];
  if (!price) return { costUsd: null };
  const usd = (Math.max(0, input - cached) * price[0] + cached * price[1] + output * price[2]) / 1e6;
  return { costUsd: Math.round(usd * 1e6) / 1e6, costEstimated: true };
}

export function parseStream(stdout) {
  const out = { ok: false, started: false, model: null, modelSource: 'unknown', version: null, summary: '', transcript: '', rateLimit: null, usage: { inputTokens: 0, outputTokens: 0, costUsd: null, turns: 0, durationMs: 0 }, tokens: { input: 0, cached: 0, output: 0 } };
  for (const line of stdout.split('\n')) {
    if (!line.startsWith('{')) continue;
    let ev;
    try {
      ev = JSON.parse(line);
    } catch {
      continue;
    }
    if (!out.model) {
      const named = codexModel({ events: [ev] });
      if (named.source === 'cli') [out.model, out.modelSource] = [named.model, 'cli'];
    }
    const type = ev.type || ev.msg?.type;
    if (type === 'turn.completed' || String(type).startsWith('item.')) out.started = true;
    if (type === 'turn.completed' && ev.usage) {
      out.ok = true;
      out.usage.turns += 1;
      out.usage.inputTokens += ev.usage.input_tokens || 0; // already includes cached_input_tokens
      out.usage.outputTokens += ev.usage.output_tokens || 0;
      out.tokens.input += ev.usage.input_tokens || 0;
      out.tokens.cached += ev.usage.cached_input_tokens || 0;
      out.tokens.output += ev.usage.output_tokens || 0;
    } else if (type === 'item.completed' && ev.item?.type === 'agent_message') {
      out.summary = ev.item.text || out.summary;
      out.transcript = keepTail(`${out.transcript}\n${ev.item.text || ''}`);
    } else if (type === 'turn.failed' || type === 'error') {
      out.ok = false;
      out.error = ev.error?.message || ev.message || 'codex reported an error';
      out.transcript = keepTail(`${out.transcript}\n${out.error}`);
    }
  }
  return out;
}

export async function runAgent({ cwd, prompt, model, timeoutMs, readOnly }) {
  const version = await installedVersion();
  const old = versionProblem(version);
  if (old) return { ok: false, started: false, error: old, runner: name };
  const started = Date.now();
  // A private temp directory per attempt, outside the clone: test suites write to $TMPDIR. Under
  // SWARM_HOME, not beside cwd: `lint --ask-agent` runs in the volunteer's own checkout.
  const tmpDir = fs.mkdtempSync(path.join(ensureDir(path.join(SWARM_HOME, 'tmp')), 'codex-'));
  let args;
  try {
    args = buildArgs({ cwd, tmpDir, model, readOnly });
  } catch (err) {
    removeTree(tmpDir);
    return { ok: false, started: false, error: err.message, runner: name };
  }
  const broken = await sandboxProblem(cwd, args, agentEnv(tmpDir));
  if (broken) {
    removeTree(tmpDir);
    return { ok: false, started: false, error: broken, runner: name };
  }
  const res = await run('codex', args, { cwd, env: agentEnv(tmpDir), input: prompt, timeoutMs, maxBuffer: 256 * 1024 * 1024 }).finally(() => removeTree(tmpDir));
  const parsed = parseStream(res.stdout);
  parsed.transcript = keepTail(`${parsed.transcript}\n${res.stderr}`);
  parsed.rateLimit = await probeQuota();
  parsed.usage.durationMs = Date.now() - started;
  if (res.timedOut) return { ...parsed, ok: false, started: undefined, error: 'agent timed out', runner: name };
  if (res.code !== 0 && !parsed.error) {
    parsed.ok = false;
    parsed.error = res.stderr.trim().split('\n').slice(-3).join(' ') || `codex exited ${res.code}`;
  }
  // The model Codex's own output named; else the one Swarm passed with --model; else the
  // top-level model of the volunteer's Codex config. Never a placeholder.
  if (!parsed.model && model) [parsed.model, parsed.modelSource] = [model, 'config'];
  if (!parsed.model) {
    const fromConfig = codexModel({ configToml: readConfig() });
    [parsed.model, parsed.modelSource] = [fromConfig.model, fromConfig.source];
  }
  Object.assign(parsed.usage, estimateCost(parsed.model, parsed.tokens));
  return { ...parsed, version, runner: name };
}

function readConfig(env = process.env) {
  try {
    return fs.readFileSync(path.join(env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'config.toml'), 'utf8');
  } catch {
    return '';
  }
}

export const loginCommand = 'codex login';

/** Whether the CLI is signed in: true, false, or null when that cannot be told. Costs no request. */
export async function loggedIn(env = process.env) {
  // A key, or a provider of the volunteer's own in config.toml, works whatever the login says.
  if (env.OPENAI_API_KEY || env.CODEX_API_KEY || /^\s*model_provider\s*=/m.test(readConfig(env))) return null;
  const res = await run('codex', ['login', 'status'], { env, timeoutMs: 15_000 });
  const said = res.stdout + res.stderr;
  return /\bnot logged in\b/i.test(said) ? false : /\blogged in\b/i.test(said) ? true : null;
}

export async function probeQuota({ guided = false, checkLocal } = {}) {
  const local = readCodexQuota(path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'sessions'));
  // A rollout may belong to a previous login. Check the active account too.
  // Neither source can override a refusal from the other.
  if (!guided || local?.status === 'rejected' || (local && checkLocal && !checkLocal(local))) return local;
  return readAccountQuota({ legacyFallback: local });
}
