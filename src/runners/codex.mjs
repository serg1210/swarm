// Runs the official OpenAI Codex CLI headlessly, under the volunteer's own login.
// Codex applies its own OS sandbox, set by a permission profile (permissionProfile below): it reads
// only system files and the work directory, writes only the work directory, and has no network.
//
// Unlike the Claude runner, which gets file tools only, Codex reads and edits through a shell
// inside that sandbox. The prompt tells it not to run the project's code; nothing but Codex's
// sandbox enforces that. Quota is a recent local estimate.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { run, keepTail } from '../util.mjs';
import { readCodexQuota } from '../quota-codex.mjs';
import { readAccountQuota } from '../codex-limits.mjs';
import { codexModel } from '../report.mjs';

export const name = 'codex';
/** Tells the prompt builder this agent works through a shell rather than file tools. */
export const hasShell = true;

/**
 * Codex's permission profile, as a `-c` override. `:minimal` is the system files a shell needs, so
 * ~/.ssh, ~/.aws, ~/.swarm/identity.json and the rest of the home directory cannot be read. The
 * clone's .git stays read-only: Swarm runs git there afterwards, outside any sandbox.
 * The built-in `workspace-write` sandbox reads the whole disk, so it is not used.
 */
export function permissionProfile(readOnly = false) {
  const clone = readOnly ? '"read"' : '{"."="write", ".git"="read", ".codex"="read", ".agents"="read"}';
  return `permissions.swarm.filesystem={":minimal"="read", ":workspace_roots"=${clone}}`;
}

export function buildArgs({ cwd, model, readOnly = false }) {
  const args = ['exec', '--json', '-c', 'default_permissions="swarm"', '-c', permissionProfile(readOnly), '--skip-git-repo-check', '--ignore-user-config', '-C', cwd];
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
  const started = Date.now();
  const res = await run('codex', buildArgs({ cwd, model, readOnly }), { cwd, input: prompt, timeoutMs, maxBuffer: 256 * 1024 * 1024 });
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
  return { ...parsed, runner: name };
}

function readConfig() {
  try {
    return fs.readFileSync(path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'config.toml'), 'utf8');
  } catch {
    return '';
  }
}

export async function probeQuota({ guided = false, checkLocal } = {}) {
  const local = readCodexQuota(path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'sessions'));
  // A rollout may belong to a previous login. Check the active account too.
  // Neither source can override a refusal from the other.
  if (!guided || local?.status === 'rejected' || (local && checkLocal && !checkLocal(local))) return local;
  return readAccountQuota({ legacyFallback: local });
}
