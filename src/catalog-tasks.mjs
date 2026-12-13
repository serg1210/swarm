import { validTask } from './catalog-entries.mjs';

const MAX_TITLE = 160;
// Control characters (whitespace controls are folded below), zero-width and bidi marks, embeddings, overrides, isolates.
const INVISIBLE = /[\x00-\x08\x0e-\x1f\x7f-\x9f​-‏‪-‮⁠-⁩﻿]/g;

function publicTitle(title) {
  const points = Array.from(title.replace(INVISIBLE, '').replace(/\s+/g, ' ').trim());
  return points.length > MAX_TITLE ? points.slice(0, MAX_TITLE - 1).join('').trimEnd() + '…' : points.join('');
}

export function publicTasks(project, tasks) {
  const result = new Map();
  for (const t of Array.isArray(tasks) ? tasks : []) {
    if (!validTask(t?.ref) || t.ref.split('/')[0] !== project || typeof t.title !== 'string' ||
        !['open','done'].includes(t.state) || result.get(t.ref)?.state === 'done') continue;
    const { ref, state } = t;
    const title = publicTitle(t.title);
    if (!title) continue;
    result.set(ref, { ref, title, size: ['S','M','L'].includes(t.size) ? t.size : 'M', state });
  }
  return [...result.values()];
}
