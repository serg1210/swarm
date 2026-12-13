import { validTask } from './catalog-entries.mjs';

const MAX_TITLE = 160;

function publicTitle(title) {
  const points = Array.from(title.replace(/\s+/g, ' ').trim());
  return points.length > MAX_TITLE ? points.slice(0, MAX_TITLE - 1).join('') + '…' : points.join('');
}

export function publicTasks(project, tasks) {
  const result = new Map();
  for (const t of Array.isArray(tasks) ? tasks : []) {
    if (!validTask(t?.ref) || t.ref.split('/')[0] !== project || typeof t.title !== 'string' || !t.title.trim() ||
        !['open','done'].includes(t.state) || result.get(t.ref)?.state === 'done') continue;
    const { ref, state } = t;
    result.set(ref, { ref, title: publicTitle(t.title), size: ['S','M','L'].includes(t.size) ? t.size : 'M', state });
  }
  return [...result.values()];
}
