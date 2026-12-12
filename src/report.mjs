// The contribution report: what produced a change. Signed inside the receipt and shown on the
// pull request, so a contribution can be judged by its model, tools, loaded extras and approach.
// No side effects: the runners hand in their events and Swarm the prompt it gave.
import crypto from 'node:crypto';

export const REPORT_VERSION = 1;
const APPROACH_MAX = 1500;
// Names that stand for "we do not know"; never recorded as a model.
const PLACEHOLDERS = new Set(['', 'unknown', 'unreported', 'codex-default', 'default']);

const realModel = (m) => typeof m === 'string' && !PLACEHOLDERS.has(m.trim().toLowerCase());
const names = (list) => (Array.isArray(list) ? list.map((x) => (typeof x === 'string' ? x : x?.name)).filter((x) => typeof x === 'string' && x) : []);

/** The text under a "## Approach" heading, up to the next heading, or null. */
export function approachOf(summary) {
  const lines = String(summary || '').split('\n');
  const start = lines.findIndex((l) => /^#{1,6}\s*approach\s*:?\s*$/i.test(l.trim()));
  if (start < 0) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => /^#{1,6}\s/.test(l.trim()));
  const text = (end < 0 ? rest : rest.slice(0, end)).join('\n').trim();
  return text ? text.slice(0, APPROACH_MAX).trim() : null;
}

/**
 * `agent`: { runner, model?, modelSource?, version?, effort?, selfReported? }.
 * `events`: the agent CLI's JSON events (Claude stream-json shape for tools and loaded extras).
 */
export function buildReport({ agent = {}, events = [], prompt = '', summary = '' }) {
  const init = events.find((e) => e?.type === 'system' && e.subtype === 'init') || {};
  let model = 'unknown';
  let modelSource = 'unknown';
  if (realModel(init.model)) [model, modelSource] = [init.model, 'cli'];
  else if (realModel(agent.model) && (agent.modelSource === 'cli' || agent.modelSource === 'config')) [model, modelSource] = [agent.model, agent.modelSource];
  else if (realModel(agent.model) && agent.selfReported) [model, modelSource] = [agent.model, 'self-reported'];

  const counts = {};
  for (const e of events) {
    if (e?.type !== 'assistant' || !Array.isArray(e.message?.content)) continue;
    for (const block of e.message.content) if (block?.type === 'tool_use' && block.name) counts[block.name] = (counts[block.name] || 0) + 1;
  }
  const tools = Object.fromEntries(Object.keys(counts).sort().map((k) => [k, counts[k]]));

  return {
    v: REPORT_VERSION,
    model,
    modelSource,
    runner: agent.runner || 'unknown',
    version: init.claude_code_version || agent.version || null,
    effort: agent.effort || null,
    tools,
    loaded: { skills: names(init.skills), plugins: names(init.plugins), mcpServers: names(init.mcp_servers) },
    promptSha256: crypto.createHash('sha256').update(String(prompt)).digest('hex'),
    approach: approachOf(summary),
  };
}

/** The model a Codex run used: named in its JSON events, else the top-level `model` of its config. */
export function codexModel({ events = [], configToml = '' } = {}) {
  for (const e of events) {
    const m = [e?.model, e?.msg?.model, e?.session?.model, e?.thread?.model].find(realModel);
    if (m) return { model: m, source: 'cli' };
  }
  for (const line of String(configToml || '').split('\n')) {
    if (/^\s*\[/.test(line)) break; // tables start here; only top-level keys count
    const m = /^\s*model\s*=\s*"([^"]*)"/.exec(line);
    if (m && realModel(m[1])) return { model: m[1], source: 'config' };
  }
  return { model: 'unknown', source: 'unknown' };
}

/** A few lines for the pull request body. */
export function reportMarkdown(report, { attempts } = {}) {
  if (!report) return [];
  const top = Object.entries(report.tools || {}).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 6);
  const list = (xs) => (xs?.length ? xs.map((x) => `\`${x}\``).join(', ') : 'none');
  return [
    '### Contribution report',
    '',
    `- model \`${report.model}\` (${report.modelSource})${report.effort ? `, effort ${report.effort}` : ''}`,
    `- runner \`${report.runner}\`, CLI version ${report.version ? `\`${report.version}\`` : 'unknown'}${attempts ? `, ${attempts} attempt(s)` : ''}`,
    `- top tools: ${top.length ? top.map(([n, k]) => `\`${n}\` ×${k}`).join(', ') : 'none reported'}`,
    `- loaded skills: ${list(report.loaded?.skills)}; plugins: ${list(report.loaded?.plugins)}`,
    `- prompt \`${String(report.promptSha256).slice(0, 12)}\``,
    '',
    report.approach ? `**Approach**\n\n${report.approach}` : '_The agent did not describe its approach._',
  ];
}
