// Runs Hermes Agent headlessly, under the volunteer's own provider setup.
//
// The agent is boxed in by Hermes's own options:
//   --toolsets file     read, write, patch and search files only: no terminal, code execution,
//                       web, browser, MCP or delegation
//   --ignore-rules      no memory, skills, SOUL.md or the repository's AGENTS.md injected
//   --max-turns         a ceiling on tool iterations
// Hermes executes tools in its local gateway process, so Swarm cannot wrap them in an OS sandbox.
// There is one gateway per HERMES_HOME, and it reads HERMES_WRITE_SAFE_ROOT from the environment it
// started with. Each attempt therefore runs as its own temporary, standalone Hermes profile, so its
// gateway is always one this run starts and the write limit always applies. Being a profile under the
// volunteer's Hermes root keeps Hermes's read guard on that root's credential stores, and lets Hermes
// borrow and refresh the root's OAuth logins under its own lock. The profile has only provider
// credentials and every messaging platform off, so its gateway never connects to a chat account.
// Inline secrets from the volunteer's config move into the profile's .env, which the guard denies,
// and config.yaml only names them as ${VAR}.
// Known gap: other reads are not confined. The agent can still read the root's config.yaml,
// memories/, state.db and SOUL.md, and anything else the volunteer's account can read. Enabling
// Hermes (`guided = true`) requires #249's secret scan of the diff, PR text and receipt to be merged.
// Swarm runs verify commands.
// Held from first contributions (`guided = false`), and refused for unattended runs because it
// cannot be stopped at a dollar amount, until a real run is verified.
// Hermes bills an API key or provider, not a plan, and reports no quota windows or per-step cost:
// Swarm cannot stop it at a dollar amount. The cost comes from Hermes's own estimate afterwards.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { run, keepTail, removeTree } from '../util.mjs';

export const name = 'hermes';
/** Hermes reports no plan quota windows: the first-contribution gate says so instead of checking. */
export const quota = 'none';
/** Held from first contributions and the site until one real run is verified; `true` enables it. */
export const guided = false;
const MAX_TURNS = 100;

export function buildArgs({ model, effort, usageFile }) {
  const args = [];
  if (usageFile) args.push('--usage-file', usageFile);
  args.push('chat', '--query-file', '-', '--format', 'stream-json', '--toolsets', 'file', '--ignore-rules', '--source', 'tool', '--max-turns', String(MAX_TURNS));
  if (model) args.push('--model', model);
  if (effort) args.push('--reasoning', effort);
  return args;
}

/** Parse `--format stream-json` output (system/init, text, tool_use, tool_result, result). */
export function parseStream(stdout) {
  const out = { ok: false, started: false, model: null, version: null, summary: '', transcript: '', rateLimit: null, events: [], usage: { inputTokens: 0, outputTokens: 0, costUsd: null, turns: 0, durationMs: 0 } };
  let text = '';
  for (const line of stdout.split('\n')) {
    if (!line.startsWith('{')) continue;
    let ev;
    try {
      ev = JSON.parse(line);
    } catch {
      continue;
    }
    if (ev.type === 'system' && ev.subtype === 'init') {
      out.model = ev.model || null;
    } else if (ev.type === 'text' && typeof ev.text === 'string') {
      out.started = true;
      text += ev.text;
    } else if (ev.type === 'tool_use') {
      out.started = true;
      out.usage.turns += 1;
      out.transcript = keepTail(`${out.transcript}\n→ ${ev.name}`);
      out.events.push({ type: 'assistant', message: { content: [{ type: 'tool_use', name: ev.name }] } });
    } else if (ev.type === 'result') {
      const t = ev.tokens || {};
      out.ok = ev.exit_code === 0 && !ev.error;
      out.error = out.ok ? undefined : String(ev.error || `hermes exited ${ev.exit_code}`).split('\n')[0].slice(0, 300);
      out.summary = typeof ev.text === 'string' && ev.text ? ev.text : text;
      out.usage.inputTokens = (t.input || 0) + (t.cache_read || 0) + (t.cache_write || 0);
      out.usage.outputTokens = t.output || 0;
      out.usage.durationMs = ev.duration_ms || 0;
      if (out.usage.inputTokens || out.usage.outputTokens) out.started = true;
    }
  }
  if (out.summary || text) out.transcript = keepTail(`${out.transcript}\n${out.summary || text}`);
  return out;
}

/** The `--usage-file` report: Hermes's own cost estimate and the model it really used. */
export function applyUsageReport(parsed, report) {
  if (!report || typeof report !== 'object') return parsed;
  if (typeof report.model === 'string' && report.model) parsed.model = report.model;
  // The grand total includes Hermes's side requests (titles, compression); it is null when unpriced.
  const usd = report.total_including_auxiliary?.estimated_cost_usd ?? report.estimated_cost_usd;
  if (Number.isFinite(usd)) Object.assign(parsed.usage, { costUsd: usd, costEstimated: true });
  return parsed;
}

/**
 * Hermes's own write guard: file tools may write only under HERMES_WRITE_SAFE_ROOT. That is the
 * clone, or for a read-only run an empty directory nobody reads. A repository's .hermes/plugins
 * never load. `home` is this attempt's private HERMES_HOME; an explicit gateway URL would bypass it.
 */
export function buildEnv({ cwd, readOnly = false, emptyDir, home }, base = process.env) {
  const env = { ...base, HERMES_WRITE_SAFE_ROOT: readOnly ? emptyDir : cwd, HERMES_ENABLE_PROJECT_PLUGINS: '0' };
  if (home) env.HERMES_HOME = home;
  delete env.HERMES_TUI_GATEWAY_URL;
  return env;
}

// Provider credentials: every api_key_env_vars and base_url_env_var in Hermes's PROVIDER_REGISTRY
// (hermes_cli/auth.py) has one of these shapes, and no messaging platform credential does.
const PROVIDER_ENV = /^[A-Z][A-Z0-9_]*_(API_KEY|BASE_URL)$|^(HF_TOKEN|ANTHROPIC_TOKEN|CLAUDE_CODE_OAUTH_TOKEN)$/;
// Every messaging platform in Hermes 0.23: the Platform enum and plugins/platforms/. An explicit
// `enabled: false` wins over credentials in the environment, so none can connect from this home.
// shortcut: a platform Hermes adds later is not listed; extend this list when Hermes adds one.
const PLATFORMS = ['a2a', 'api_server', 'bluebubbles', 'buzz', 'discord', 'email', 'google_chat', 'irc', 'line', 'matrix',
  'mattermost', 'msgraph_webhook', 'ntfy', 'photon', 'raft', 'relay', 'signal', 'simplex', 'slack', 'sms', 'teams',
  'telegram', 'webhook', 'whatsapp', 'whatsapp_cloud'];
// Config sections a run needs: the model choice and custom endpoints.
const CONFIG_KEYS = ['model', 'providers', 'custom_providers'];
// Attempt profiles are named this way; cleanup touches no other profile.
const PREFIX = 'swarm-attempt-';
const ATTEMPT = /^swarm-attempt-[0-9a-f]{12}$/;
const STALE_MS = 24 * 3600 * 1000;

/** The .env lines that set a model provider's key or endpoint; every other line is dropped. */
export function providerEnv(text) {
  const kept = text.split(/\r?\n/).filter((line) => PROVIDER_ENV.test(line.replace(/^\s*(export\s+)?/, '').split('=')[0].trim()));
  return kept.length ? kept.join('\n') + '\n' : '';
}

/**
 * config.yaml for the attempt profile, as JSON (which YAML reads): the given sections, every platform
 * off, and standalone, so the volunteer's host gateway never serves it and it never serves theirs.
 */
export function homeConfig(sections) {
  return JSON.stringify({
    ...sections,
    platforms: Object.fromEntries(PLATFORMS.map((p) => [p, { enabled: false }])),
    gateway: { standalone: true },
  }, null, 2) + '\n';
}

function readOptional(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
}

/**
 * The volunteer's Hermes root: $HERMES_HOME, else ~/.hermes. A named profile is refused: the attempt
 * profile borrows the root's logins, so the model and keys would not match that profile's.
 */
export function hermesRoot(base = process.env) {
  const set = (base.HERMES_HOME || '').trim().replace(/^~(?=$|\/)/, os.homedir());
  const root = path.resolve(set || path.join(os.homedir(), '.hermes'));
  const sticky = (readOptional(path.join(root, 'active_profile')) || '').trim();
  const named = path.basename(path.dirname(root)) === 'profiles' ? path.basename(root) : !set && sticky && sticky !== 'default' ? sticky : null;
  if (named) {
    const home = path.basename(path.dirname(root)) === 'profiles' ? path.dirname(path.dirname(root)) : root;
    throw new Error(`Hermes uses the profile "${named}". Swarm runs Hermes from its default profile only. Retry with HERMES_HOME=${home} set for that one command, or run \`hermes profile use default\`, which changes your default profile.`);
  }
  return root;
}

export function alive(pid) {
  try {
    process.kill(pid, 0);
  } catch (e) {
    return e.code === 'EPERM';
  }
  // A zombie still answers signal 0, and under an init that never reaps (a bare container) it stays one.
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
    // A zombie leader with live threads is still running: only a single-thread zombie is gone.
    return stat[stat.lastIndexOf(')') + 2] !== 'Z' || fs.readdirSync(`/proc/${pid}/task`).length > 1;
  } catch (e) {
    // Reaped since signal 0 (Linux) is gone; no /proc at all (macOS) leaves signal 0 as the answer.
    return !(e.code === 'ENOENT' && fs.existsSync('/proc/self/stat'));
  }
}

/**
 * Stop an attempt profile's gateway, if any, and delete the profile. Synchronous: also runs on exit.
 * `gateway stop` can return before the daemon has written its last logs, which would recreate the
 * profile, so wait for that process to end (killing it after 15s) before deleting.
 */
export function removeProfile(home, base = process.env) {
  let pid;
  try {
    const record = JSON.parse(fs.readFileSync(path.join(home, 'gateway.pid'), 'utf8'));
    if (Number.isSafeInteger(record.pid) && path.resolve(record.hermes_home) === path.resolve(home)) pid = record.pid;
  } catch {
    // No gateway was started.
  }
  spawnSync('hermes', ['gateway', 'stop', '-y'], { env: { ...base, HERMES_HOME: home }, stdio: 'ignore', timeout: 60_000 });
  const pause = new Int32Array(new SharedArrayBuffer(4));
  for (let i = 0; pid && alive(pid) && i < 150; i++) Atomics.wait(pause, 0, 0, 100);
  try {
    if (pid && alive(pid)) process.kill(pid, 'SIGKILL');
  } catch {
    // It ended between the check and the kill.
  }
  fs.rmSync(home, { recursive: true, force: true });
}

/**
 * What a killed run left more than a day ago: attempt profiles (their gateways stopped first) and
 * swarm-hermes-* scratch directories.
 */
export function removeStale(root, now = Date.now(), base = process.env, tmp = os.tmpdir()) {
  const removed = [];
  for (const n of fs.readdirSync(tmp).filter((f) => f.startsWith('swarm-hermes-'))) {
    const dir = path.join(tmp, n);
    try {
      const stat = fs.lstatSync(dir);
      if (!stat.isDirectory() || now - stat.mtimeMs < STALE_MS) continue;
    } catch {
      continue;
    }
    removeTree(dir);
    removed.push(dir);
  }
  let names;
  try {
    names = fs.readdirSync(path.join(root, 'profiles'));
  } catch {
    return removed;
  }
  for (const n of names) {
    const home = path.join(root, 'profiles', n);
    try {
      const stat = fs.lstatSync(home); // a symlink is not ours: never aim `gateway stop` at its target
      if (!ATTEMPT.test(n) || !stat.isDirectory() || now - stat.mtimeMs < STALE_MS) continue;
    } catch {
      continue;
    }
    removeProfile(home, base);
    removed.push(home);
  }
  return removed;
}

// Config keys Hermes masks as credentials in `hermes config get`.
const SECRET_KEY = /api_?key|token|secret|password/i;

/**
 * Move every inline secret in `sections` into env lines, leaving `${VAR}` references, which Hermes
 * expands from the profile's .env. Returns { sections, env }.
 */
export function moveSecrets(sections) {
  const env = [];
  const walk = (value, key) => {
    if (typeof value === 'string' && SECRET_KEY.test(key) && value && !/^\$\{[A-Za-z0-9_]+\}$/.test(value)) {
      const name = `SWARM_HERMES_SECRET_${env.length + 1}`;
      env.push(`${name}=${JSON.stringify(value)}`);
      return '${' + name + '}';
    }
    if (Array.isArray(value)) return value.map((v) => walk(v, key));
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, walk(v, k)]));
    return value;
  };
  return { sections: walk(sections, ''), env: env.length ? env.join('\n') + '\n' : '' };
}

/**
 * A standalone Hermes profile for this attempt under the volunteer's root, owner-only. It holds the
 * provider lines of their .env and a config.yaml with their model sections and every messaging
 * platform disabled. No auth.json: Hermes reads the root's OAuth logins as a profile's fallback and
 * writes a refreshed one back to the root itself, under its own auth.lock.
 */
export async function privateHome(base = process.env) {
  const root = hermesRoot(base);
  const sections = {};
  await Promise.all(CONFIG_KEYS.map(async (key) => {
    // --raw: an inline api_key must reach the run; moveSecrets keeps it out of config.yaml.
    // The pin keeps Hermes on the root even when active_profile names another profile.
    const res = await run('hermes', ['config', 'get', key, '--json', '--raw'], { env: { ...base, HERMES_HOME: root, HERMES_GATEWAY_PROFILE_PIN: '1' }, timeoutMs: 60_000 }).catch(() => null);
    if (res?.code !== 0) return; // not set
    try {
      sections[key] = JSON.parse(res.stdout);
    } catch {
      // Not JSON: Hermes's defaults apply to this section.
    }
  }));
  fs.mkdirSync(path.join(root, 'profiles'), { recursive: true, mode: 0o700 });
  const home = path.join(root, 'profiles', PREFIX + randomBytes(6).toString('hex'));
  fs.mkdirSync(home, { mode: 0o700 });
  const moved = moveSecrets(sections);
  fs.writeFileSync(path.join(home, 'config.yaml'), homeConfig(moved.sections), { mode: 0o600 });
  const dotenv = readOptional(path.join(root, '.env'));
  fs.writeFileSync(path.join(home, '.env'), (dotenv ? providerEnv(dotenv) : '') + moved.env, { mode: 0o600 });
  return { root, home };
}

const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];

/** Run `cleanup` once: when called, when the process exits, or on a signal, which it then re-raises. */
export function onceOnExit(cleanup) {
  let done = false;
  const handlers = new Map();
  const finish = () => {
    if (done) return;
    done = true;
    process.removeListener('exit', finish);
    for (const [signal, handler] of handlers) process.removeListener(signal, handler);
    cleanup();
  };
  for (const signal of SIGNALS) {
    const handler = () => {
      finish();
      if (process.listenerCount(signal) === 0) process.kill(process.pid, signal);
    };
    handlers.set(signal, handler);
    process.once(signal, handler);
  }
  process.once('exit', finish);
  return finish;
}

export async function runAgent({ cwd, prompt, model, effort, timeoutMs, readOnly }) {
  let profile;
  try {
    removeStale(hermesRoot());
    profile = await privateHome();
  } catch (e) {
    return { ok: false, started: false, error: e.message, summary: '', transcript: '', events: [], usage: { inputTokens: 0, outputTokens: 0, costUsd: null, turns: 0, durationMs: 0 }, runner: name };
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-hermes-'));
  const usageFile = path.join(dir, 'usage.json');
  const emptyDir = path.join(dir, 'no-writes');
  fs.mkdirSync(emptyDir);
  // On a crash or Ctrl-C too: the gateway would otherwise idle on, and the profile would stay listed.
  // The client goes first, so it cannot write into the profile after it is deleted.
  let child;
  const cleanup = onceOnExit(() => {
    child?.kill('SIGKILL');
    removeProfile(profile.home);
    removeTree(dir);
  });
  try {
    const env = buildEnv({ cwd, readOnly, emptyDir, home: profile.home });
    const res = await run('hermes', buildArgs({ model, effort, usageFile }), { cwd, env, input: prompt, timeoutMs, maxBuffer: 256 * 1024 * 1024, onSpawn: (c) => (child = c) });
    const parsed = parseStream(res.stdout);
    try {
      applyUsageReport(parsed, JSON.parse(fs.readFileSync(usageFile, 'utf8')));
    } catch {
      // No report: tokens from the stream stay, the cost stays unknown.
    }
    if (!parsed.model && model) parsed.model = model;
    parsed.transcript = keepTail(`${parsed.transcript}\n${res.stderr}`);
    if (res.timedOut) return { ...parsed, ok: false, started: undefined, error: 'agent timed out', runner: name };
    if (!parsed.ok && !parsed.error) parsed.error = res.stderr.trim().split('\n').slice(-3).join(' ') || `hermes exited ${res.code}`;
    return { ...parsed, runner: name };
  } finally {
    cleanup();
  }
}

export async function probeQuota() {
  return null;
}
