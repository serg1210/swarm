export const homeRepo = 'serg1210/swarm';
export const validRepo = x => typeof x === 'string' && /^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?\/(?!\.{1,2}$)[a-z0-9_.][a-z0-9._-]{0,99}$/i.test(x);
export const validRef = x => typeof x === 'string' && /^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*$/.test(x);

export function targetCommand(choice) {
  const { repo, ref, runner } = choice || {};
  if (!validRepo(repo) || !validRef(ref) || !['claude', 'codex'].includes(runner)) return null;
  return `npx github:${homeRepo} first --repo ${repo} --task ${ref}`;
}
