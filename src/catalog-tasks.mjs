import { validTask } from './catalog-entries.mjs';

export function publicTasks(project, tasks) {
  const result = new Map();
  for (const t of Array.isArray(tasks) ? tasks : []) {
    if (!validTask(t?.ref) || t.ref.split('/')[0] !== project || typeof t.title !== 'string' || !t.title.trim() ||
        !['open','done'].includes(t.state) || result.get(t.ref)?.state === 'done') continue;
    const { ref, state } = t;
    result.set(ref, { ref, title: t.title.trim(), size: ['S','M','L'].includes(t.size) ? t.size : 'M', state });
  }
  return [...result.values()];
}
