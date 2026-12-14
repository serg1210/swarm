// Runs OpenCode headlessly (`opencode run --format json`), under the volunteer's own provider setup.
//
// The agent is boxed in by OpenCode's own permissions, set through the environment so a
// repository cannot loosen them:
//   OPENCODE_PERMISSION                 read, list, glob, grep and (unless read-only) edit only;
//                                       shell, web, subagents, skills and any other tool denied
//   external_directory deny             no file outside the work directory
//   OPENCODE_DISABLE_PROJECT_CONFIG     the repository's opencode.json and .opencode/ are ignored
//   --pure                              no external plugins
// `opencode run` rejects any permission it would otherwise ask about. Swarm, not the agent, runs
// the project's verify commands, inside the sandbox.
// OpenCode bills an API key or provider and reports no quota windows. It reports each step's cost,
// so Swarm stops the run once the budget is spent (it can overshoot by one step).
import { run, keepTail } from '../util.mjs';

export const name = 'opencode';
/** OpenCode reports no plan quota windows: the first-contribution gate says so instead of checking. */
export const quota = 'none';
/** Swarm ends the run once the reported cost reaches the budget. */
export const stopsAtBudget = true;

export function permissions({ readOnly = false } = {}) {
  // Last matching rule wins: deny everything, then allow the file tools. Naming each risky tool
  // also overrides a value the volunteer's own config gives it.
  const deny = 'deny';
  return { '*': deny, bash: deny, task: deny, webfetch: deny, websearch: deny, codesearch: deny, skill: deny,
    read: 'allow', list: 'allow', glob: 'allow', grep: 'allow', edit: readOnly ? deny : 'allow', external_directory: deny };
}

export function buildEnv({ readOnly } = {}, base = process.env) {
  return {
    ...base,
    OPENCODE_PERMISSION: JSON.stringify(permissions({ readOnly })),
    OPENCODE_DISABLE_PROJECT_CONFIG: '1',
    OPENCODE_DISABLE_CLAUDE_CODE: '1',
    OPENCODE_DISABLE_EXTERNAL_SKILLS: '1',
    OPENCODE_DISABLE_AUTOUPDATE: '1',
    OPENCODE_DISABLE_LSP_DOWNLOAD: '1',
  };
}

// The prompt goes on stdin (`opencode run` reads it when stdin is not a terminal), so it is never
// parsed as an option and has no command-line size limit.
export function buildArgs({ cwd, model, effort }) {
  const args = ['run', '--format', 'json', '--pure', '--dir', cwd];
  if (model) args.push('--model', model);
  if (effort) args.push('--variant', effort);
  return args;
}

/** Parse `--format json` events (step_start, text, tool_use, step_finish, error). */
export function parseStream(stdout) {
  const out = { ok: false, started: false, model: null, version: null, summary: '', transcript: '', rateLimit: null, events: [], usage: { inputTokens: 0, outputTokens: 0, costUsd: 0, turns: 0, durationMs: 0 } };
  let steps = 0;
  for (const line of stdout.split('\n')) {
    if (!line.startsWith('{')) continue;
    let ev;
    try {
      ev = JSON.parse(line);
    } catch {
      continue;
    }
    const part = ev.part || {};
    if (ev.type === 'text' && typeof part.text === 'string') {
      out.started = true;
      out.summary = part.text;
      out.transcript = keepTail(`${out.transcript}\n${part.text}`);
    } else if (ev.type === 'tool_use') {
      out.started = true;
      out.usage.turns += 1;
      out.transcript = keepTail(`${out.transcript}\n→ ${part.tool}`);
      out.events.push({ type: 'assistant', message: { content: [{ type: 'tool_use', name: part.tool }] } });
    } else if (ev.type === 'step_finish') {
      const t = part.tokens || {};
      steps += 1;
      out.started = true;
      out.usage.inputTokens += (t.input || 0) + (t.cache?.read || 0) + (t.cache?.write || 0);
      out.usage.outputTokens += (t.output || 0) + (t.reasoning || 0);
      out.usage.costUsd += Number.isFinite(part.cost) ? part.cost : 0;
    } else if (ev.type === 'error') {
      const e = ev.error || {};
      out.error = String(e.data?.message || e.message || e.name || 'opencode reported an error').split('\n')[0].slice(0, 300);
      out.transcript = keepTail(`${out.transcript}\n${out.error}`);
    }
  }
  out.ok = steps > 0 && !out.error;
  return out;
}

export async function runAgent({ cwd, prompt, model, effort, budgetUsd, timeoutMs, readOnly }) {
  // The dollar stop is what lets OpenCode run without readable quota, so no run starts without it.
  if (!(budgetUsd > 0)) return { ok: false, started: false, error: 'OpenCode needs a budget above $0: Swarm stops it there.', runner: name };
  const started = Date.now();
  let partial = ''; // a line split across chunks
  let spent = 0;
  let overBudget = false;
  const onStdout = (chunk, child) => {
    const lines = (partial + chunk).split('\n');
    partial = lines.pop();
    for (const line of lines) spent += parseStream(line).usage.costUsd;
    if (!overBudget && spent >= budgetUsd) {
      overBudget = true;
      child.kill('SIGTERM');
    }
  };
  const res = await run('opencode', buildArgs({ cwd, model, effort }), { cwd, env: buildEnv({ readOnly }), input: prompt, timeoutMs, maxBuffer: 256 * 1024 * 1024, onStdout });
  const parsed = parseStream(res.stdout);
  parsed.usage.durationMs = Date.now() - started;
  if (model) parsed.model = model;
  parsed.transcript = keepTail(`${parsed.transcript}\n${res.stderr}`);
  if (res.timedOut) return { ...parsed, ok: false, started: undefined, error: 'agent timed out', runner: name };
  if (overBudget) return { ...parsed, ok: false, error: `stopped at the $${budgetUsd} budget`, runner: name };
  if (res.code !== 0 && !parsed.error) parsed.error = res.stderr.trim().split('\n').slice(-3).join(' ') || `opencode exited ${res.code}`;
  if (res.code !== 0) parsed.ok = false;
  return { ...parsed, runner: name };
}

export async function probeQuota() {
  return null;
}
