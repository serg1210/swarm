// Runs Hermes Agent headlessly, under the volunteer's own provider setup.
//
// The agent is boxed in by Hermes's own options:
//   --toolsets file     read, write, patch and search files only: no terminal, code execution,
//                       web, browser, MCP or delegation
//   --ignore-rules      no memory, skills, SOUL.md or the repository's AGENTS.md injected
//   --max-turns         a ceiling on tool iterations
// Hermes executes tools in its local gateway process, so Swarm cannot wrap them in an OS sandbox.
// There is one gateway per HERMES_HOME, and it reads HERMES_WRITE_SAFE_ROOT from the environment it
// started with. Each attempt therefore gets its own temporary home, so its gateway is always one this
// run starts and the write limit always applies. Reads are not confined. Swarm runs verify commands.
// Held from first contributions (`guided = false`), and refused for unattended runs because it
// cannot be stopped at a dollar amount, until a real run is verified.
// Hermes bills an API key or provider, not a plan, and reports no quota windows or per-step cost:
// Swarm cannot stop it at a dollar amount. The cost comes from Hermes's own estimate afterwards.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { run, keepTail } from '../util.mjs';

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

// What a run needs from the volunteer's Hermes: the model choice and the provider credentials.
// Sessions, memory, skills, cron and kanban stay behind.
const HOME_FILES = ['config.yaml', '.env', 'auth.json'];

/**
 * A private HERMES_HOME under `dir` (outside the clone), holding owner-only copies of HOME_FILES.
 * Hermes keys its gateway by home, so no gateway already running can serve this attempt.
 */
export function privateHome(dir, base = process.env) {
  const source = base.HERMES_HOME || path.join(os.homedir(), '.hermes');
  const home = path.join(dir, 'home');
  fs.mkdirSync(home, { mode: 0o700 });
  for (const file of HOME_FILES) {
    let data;
    try {
      data = fs.readFileSync(path.join(source, file));
    } catch (e) {
      if (e.code === 'ENOENT') continue;
      throw e;
    }
    fs.writeFileSync(path.join(home, file), data, { mode: 0o600 });
  }
  return home;
}

export async function runAgent({ cwd, prompt, model, effort, timeoutMs, readOnly }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-hermes-'));
  const usageFile = path.join(dir, 'usage.json');
  const emptyDir = path.join(dir, 'no-writes');
  fs.mkdirSync(emptyDir);
  let env;
  try {
    env = buildEnv({ cwd, readOnly, emptyDir, home: privateHome(dir) });
    const res = await run('hermes', buildArgs({ model, effort, usageFile }), { cwd, env, input: prompt, timeoutMs, maxBuffer: 256 * 1024 * 1024 });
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
    // The gateway this run started would otherwise idle on for minutes in a deleted home.
    if (env) await run('hermes', ['gateway', 'stop', '-y'], { cwd: dir, env, timeoutMs: 60_000 }).catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

export async function probeQuota() {
  return null;
}
