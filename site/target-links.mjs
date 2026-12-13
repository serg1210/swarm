import { homeRepo, validRepo, validRef } from './target-command.mjs';

export function taskLink(repo, ref) {
  if (!validRepo(repo) || !validRef(ref)) return null;
  if (repo.toLowerCase() === homeRepo) return '?task=' + ref;
  return '?' + new URLSearchParams({ task: ref, projectKey: repo + '#' + ref.split('/')[0] });
}

export function resolveTarget(search, entries) {
  const params = new URLSearchParams(search);
  const refs = params.getAll('task'), keys = params.getAll('projectKey');
  if (refs.length !== 1 || keys.length > 1 || !validRef(refs[0]) || !Array.isArray(entries)) return null;
  const ref = refs[0], project = ref.split('/')[0];
  const [repo, id, extra] = (keys[0] ?? homeRepo + '#' + project).split('#');
  if (!validRepo(repo) || id !== project || extra !== undefined) return null;
  const found = entries.filter(e => validRepo(e?.repo) && e.repo.toLowerCase() === repo.toLowerCase() && e.project === project);
  return found.length === 1 ? { repo: found[0].repo, ref } : null;
}
