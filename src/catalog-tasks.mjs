import { validTask } from './catalog-entries.mjs';

const MAX_TITLE = 160;

// Control characters except the whitespace ones folded below, zero-width characters and bidi controls.
// A zero-width joiner between two emoji is kept so joined emoji stay whole.
const INVISIBLE = /[\u0000-\u0008\u000e-\u001f\u007f-\u009f​‌⁠﻿‪-‮⁦-⁩]|(?<!\p{Extended_Pictographic}[\u{fe0f}\u{1f3fb}-\u{1f3ff}]?)‍|‍(?!\p{Extended_Pictographic})/gu;

function publicTitle(title) {
  const points = Array.from(title.replace(INVISIBLE, '').replace(/\s+/g, ' ').trim());
  return points.length > MAX_TITLE ? points.slice(0, MAX_TITLE - 1).join('').trimEnd() + '…' : points.join('');
}

export function publicTasks(project, tasks) {
  const result = new Map();
  for (const t of Array.isArray(tasks) ? tasks : []) {
    if (!validTask(t?.ref) || t.ref.split('/')[0] !== project || typeof t.title !== 'string' ||
        !['open','done'].includes(t.state) || result.get(t.ref)?.state === 'done') continue;
    const title = publicTitle(t.title);
    if (!title) continue;
    const { ref, state } = t;
    result.set(ref, { ref, title, size: ['S','M','L'].includes(t.size) ? t.size : 'M', state });
  }
  return [...result.values()];
}
