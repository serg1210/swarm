// Search the displayed catalog only. Never mutate the model, change task selection,
// send the query to GitHub, or treat a suggested listing as an automation project.
export function projectSearch(input, status, registered, directory, load = () => import('./vendor/fuse.mjs')) {
  let entries = [], suggested = new Set(), Fuse, index, loading;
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
    for (const row of registered.querySelectorAll('tr[data-pid]')) {
      row.hidden = Boolean(found && !found.has(row.dataset.pid));
      if (!row.hidden) count++;
    }
    let hasSuggestion = false, hasListing = false;
    for (const row of directory.querySelectorAll('li')) {
      const repo = row.querySelector('[data-repository]').dataset.repository;
      row.hidden = Boolean(found && !found.has(repo));
      if (!row.hidden) {
        count++;
        if (suggested.has(repo)) hasSuggestion = true;
        else hasListing = true;
      }
    }
    // A group without a match hides with its heading.
    for (const [group, shown] of [['listed', hasListing], ['suggested', hasSuggestion]]) {
      const heading = directory.querySelector(`[data-group-of="${group}"] h2`);
      if (heading) heading.closest('section').hidden = !shown;
    }
    status.textContent = !found ? '' : count ? count + (count === 1 ? ' project' : ' projects') : 'No matching projects';
  }

  function update(projects, listings) {
    // Registered keys include the repository and project. Public keys are deduplicated slugs.
    entries = [...projects, ...listings].map(p => ({ key: p.key || p.repo, fields: fields(p) }));
    suggested = new Set(listings.filter(p => p.number).map(p => p.repo));
    index = null;
    apply();
  }

  input.addEventListener('input', apply);
  return { update, apply };
}
