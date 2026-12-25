// Runs the official Claude Code CLI headlessly, under the volunteer's own login.
//
// The agent is deliberately boxed in:
//   --restricted            no Bash or other code-running tools, no WebFetch, file tools confined
//                           to the work directory, user/project settings ignored
//   --tools                 only read/search/edit tools are offered at all
//   --strict-mcp-config     no MCP servers
//   disableAllHooks         a repository cannot make the CLI run hook commands
//   --max-budget-usd        hard cap per task
// Swarm, not the agent, runs the project's verify commands, inside the sandbox.
import { run, keepTail } from '../util.mjs';

export const name = 'claude';
const EDIT_TOOLS = 'Read,Edit,Write,Glob,Grep';
const READ_TOOLS = 'Read,Glob,Grep';

export function buildArgs({ model, budgetUsd, effort, readOnly = false, tools }) {
  const args = [
    '-p',
    '--output-format', 'stream-json',
    '--verbose',
    '--restricted',
    '--strict-mcp-config',
    '--no-session-persistence',
    '--disable-slash-commands',
    '--settings', '{"disableAllHooks":true}',
    '--permission-mode', readOnly ? 'default' : 'acceptEdits',
    '--tools', tools ?? (readOnly ? READ_TOOLS : EDIT_TOOLS),
  ];
  if (budgetUsd) args.push('--max-budget-usd', String(budgetUsd));
  if (model) args.push('--model', model);
  if (effort) args.push('--effort', effort);
  return args;
}

/** Parse the stream-json output into a normalized result. Exported for tests. */
export function parseStream(stdout) {
  // `started`: the model answered at least once. A CLI that cannot start (not logged in) sends
  // only a "<synthetic>" message of its own, so this stays false.
  // `events`: what the contribution report needs (src/report.mjs), kept small: the init event and
  // the tool names the agent called, not their inputs.
  // `transcript`: the end of what the agent said and which tools it called, kept locally on failure.
  const out = { ok: false, started: false, model: null, version: null, summary: '', transcript: '', rateLimit: null, events: [], usage: { inputTokens: 0, outputTokens: 0, costUsd: 0, turns: 0, durationMs: 0 } };
  for (const line of stdout.split('\n')) {
    if (!line.startsWith('{')) continue;
    let ev;
    try {
      ev = JSON.parse(line);
    } catch {
      continue;
    }
    if (ev.type === 'assistant' && Array.isArray(ev.message?.content)) {
      for (const b of ev.message.content) {
        const said = b?.type === 'text' ? b.text : b?.type === 'tool_use' ? `→ ${b.name}` : '';
        if (said) out.transcript = keepTail(`${out.transcript}\n${said}`);
      }
      const content = ev.message.content.filter((b) => b?.type === 'tool_use').map((b) => ({ type: 'tool_use', name: b.name }));
      if (content.length) out.events.push({ type: 'assistant', message: { content } });
    }
    if (ev.type === 'system' && ev.subtype === 'init') {
      out.model = ev.model;
      out.version = ev.claude_code_version;
      const { type, subtype, model, claude_code_version, skills, plugins, mcp_servers } = ev;
      out.events.push({ type, subtype, model, claude_code_version, skills, plugins, mcp_servers });
    } else if (ev.type === 'assistant' && ev.message?.model && ev.message.model !== '<synthetic>') {
      out.started = true;
    } else if (ev.type === 'rate_limit_event' && ev.rate_limit_info) {
      out.rateLimit = normalizeRateLimit(ev.rate_limit_info);
    } else if (ev.type === 'result') {
      const u = ev.usage || {};
      out.ok = !ev.is_error && ev.subtype !== 'error_max_budget_usd';
      // On an error the CLI can still say subtype "success"; the message is in `result`.
      const said = ev.is_error && typeof ev.result === 'string' ? ev.result.trim().split('\n')[0].slice(0, 300) : '';
      out.error = out.ok ? undefined : said || ev.subtype || ev.terminal_reason || 'agent reported an error';
      out.summary = typeof ev.result === 'string' ? ev.result : '';
      if (out.summary) out.transcript = keepTail(`${out.transcript}\n${out.summary}`);
      out.usage = {
        inputTokens: (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0),
        outputTokens: u.output_tokens || 0,
        costUsd: ev.total_cost_usd || 0,
        turns: ev.num_turns || 0,
        durationMs: ev.duration_ms || 0,
      };
    }
  }
  return out;
}

export function normalizeRateLimit(info) {
  const win = (w) => (w ? { utilization: w.utilization ?? null, resetsAt: w.resetsAt ? new Date(w.resetsAt * 1000).toISOString() : null, status: w.status } : null);
  return {
    status: info.status,
    fiveHour: win(info.unifiedWindows?.five_hour),
    weekly: win(info.unifiedWindows?.seven_day),
  };
}

export async function runAgent({ cwd, prompt, model, budgetUsd, effort, timeoutMs, readOnly }) {
  const res = await run('claude', buildArgs({ model, budgetUsd, effort, readOnly }), { cwd, input: prompt, timeoutMs, maxBuffer: 256 * 1024 * 1024 });
  const parsed = parseStream(res.stdout);
  parsed.transcript = keepTail(`${parsed.transcript}\n${res.stderr}`);
  if (res.timedOut) return { ...parsed, ok: false, started: undefined, error: 'agent timed out' }; // a timeout is never a setup problem
  if (res.code !== 0 && parsed.ok) {
    parsed.ok = false;
    parsed.error = res.stderr.trim().split('\n').slice(-3).join(' ') || `claude exited ${res.code}`;
  }
  if (!parsed.ok && !parsed.error) parsed.error = (res.stderr || res.stdout).trim().split('\n').slice(-3).join(' ') || `claude exited ${res.code}`;
  return { ...parsed, runner: name };
}

export const loginCommand = 'claude auth login';

/**
 * Whether the CLI is signed in: true, false, or null when that cannot be told. Costs no request.
 * A key or cloud credentials in the environment work whatever the CLI's own login says, so those
 * are never called signed out. Nor is a cloud session: its login is handed to the session itself,
 * a child process may not see it, and the session does the task without starting this CLI.
 */
export async function loggedIn(env = process.env) {
  if (env.CLAUDE_CODE_REMOTE === 'true') return null;
  if (Object.keys(env).some((k) => /^(ANTHROPIC_(API_KEY|AUTH_TOKEN)|CLAUDE_CODE_(OAUTH_TOKEN|USE_BEDROCK|USE_VERTEX))$/.test(k) && env[k])) return null;
  const res = await run('claude', ['auth', 'status'], { env, timeoutMs: 15_000 });
  try {
    const answer = JSON.parse(res.stdout).loggedIn;
    return typeof answer === 'boolean' ? answer : null;
  } catch {
    return null; // an older CLI, or one that printed something else
  }
}

/** One tiny request to read the account's current rate-limit windows. */
export async function probeQuota() {
  const res = await run('claude', buildArgs({ model: 'haiku', budgetUsd: 0.05, tools: '' }), { input: 'Reply with: ok', timeoutMs: 60_000 });
  return parseStream(res.stdout).rateLimit;
}
