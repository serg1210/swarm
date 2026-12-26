// Search the listed projects only. Never mutate the model, change task selection or send the query to GitHub.
export function projectSearch(input, status, registered, load = () => import('./vendor/fuse.mjs')) {
  let entries = [], Fuse, index, loading;
  const fields = p => [p.name, p.repo, p.description, p.summary,
    ...(p.tasks || []).flatMap(t => [t.ref, t.title, t.outcome])].filter(v => typeof v === 'string' && v);

  function matches(query) {
    if (!query) return null;
    if (!loading) {
      loading = load().then(module => { Fuse = module.default; apply(); }).catch(() => {});
    }
    if (Fuse) {
      try {
        index ??= new Fuse(entries, { keys: ['fields'], ignoreLocation: true, threshold: 0.32 });
        return new Set(index.search(query).map(hit => hit.item.key));
      } catch {
        Fuse = index = null; // Keep literal search if a vendor asset is incompatible.
      }
    }
    // Each word may match a different field, such as a project name and a task title.
    const words = query.toLowerCase().split(/\s+/);
    return new Set(entries.filter(p => {
      const fields = p.fields.map(f => f.toLowerCase());
      return words.every(word => fields.some(f => f.includes(word)));
    }).map(p => p.key));
  }

  function apply() {
    const found = matches((input.value || '').trim());
    let count = 0;
    for (const row of registered.querySelectorAll('[data-pid]')) {
      row.hidden = Boolean(found && !found.has(row.dataset.pid));
      if (!row.hidden) count++;
    }
    status.textContent = !found ? '' : count ? count + (count === 1 ? ' project' : ' projects') : 'No matching projects';
  }

  function update(projects) {
    entries = projects.map(p => ({ key: p.key || p.repo, fields: fields(p) }));
    index = null;
    apply();
  }

  input.addEventListener('input', apply);
  return { update, apply };
}
