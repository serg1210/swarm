export const homeRepo = 'serg1210/swarm';
export const validRepo = x => typeof x === 'string' && /^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?\/(?!\.{1,2}$)[a-z0-9_.][a-z0-9._-]{0,99}$/i.test(x);
export const validRef = x => typeof x === 'string' && /^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*$/.test(x);

/** The agent CLIs a volunteer can pick, as the page names them. Matches agentNames in src/runners/index.mjs. */
export const runnerLabels = { claude: 'Claude Code', codex: 'Codex', hermes: 'Hermes Agent', opencode: 'OpenCode' };

export function targetCommand(choice) {
  const { repo, ref, runner } = choice || {};
  if (!validRepo(repo) || !validRef(ref) || !Object.hasOwn(runnerLabels, runner)) return null;
  return `npx github:${homeRepo} first --repo ${repo} --task ${ref}`;
}
