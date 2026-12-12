// The feed supplies every word. Only the reveal and spinner run on a local clock.
const frames = ['·', '✢', '✳', '✶', '✻', '✽', '✻', '✶', '✳', '✢'];
const tickMs = 60;

export function elapsed(at, now) {
  const seconds = Math.max(0, Math.floor((now - Date.parse(at)) / 1000));
  if (!Number.isFinite(seconds)) return '';
  if (seconds < 60) return seconds + 's';
  return Math.floor(seconds / 60) + 'm ' + String(seconds % 60).padStart(2, '0') + 's';
}

// One timeline per working session, shared by the row, overview and full feed.
// Rendering a different tab, reordering rows or receiving a heartbeat must not
// replay an old step. Removing the last line also stops the animation clock.
export function connectStreams(doc, motion, clock = globalThis) {
  let states = new Map();
  let views = [];
  let timer = null;
  let offset = 0;

  function paint() {
    const now = clock.Date.now();
    for (const { spin, text, state } of views) {
      const age = Math.max(0, now - state.changed);
      const n = motion.matches ? state.chars.length : (1 + Math.floor(age / tickMs)) * 2;
      const count = Math.min(n, state.chars.length);
      if (text.dataset.shown !== String(count)) {
        text.textContent = state.chars.slice(0, count).join('');
        text.dataset.shown = String(count);
      }
      const frame = motion.matches ? '✳' : frames[(Math.floor(now / (tickMs * 2)) + state.offset) % frames.length];
      if (spin.textContent !== frame) spin.textContent = frame;
    }
  }

  function resume() {
    if (timer !== null) clock.clearInterval(timer);
    timer = null;
    if (!views.length || doc.hidden) return;
    paint();
    if (!motion.matches) timer = clock.setInterval(paint, tickMs);
  }

  function sync() {
    const next = new Map();
    const now = clock.Date.now();
    views = [];
    for (const line of doc.querySelectorAll('[data-line]')) {
      const key = line.dataset.line;
      const text = line.querySelector('.ll-status');
      const spin = line.querySelector('.spin');
      const value = text.dataset.status;
      const previous = states.get(key);
      let state = next.get(key) || states.get(key);
      if (!state || state.value !== value) {
        state = { value, chars: Array.from(value), changed: motion.matches ? -Infinity : now, offset: state?.offset ?? offset++ * 3 };
        // A previously mounted node can also be updated in place.
        delete text.dataset.shown;
      }
      if (!doc.hidden && !motion.matches && previous !== state) {
        line.animate?.([{ opacity: 0, transform: 'translateY(3px)' }, { opacity: 1, transform: 'translateY(0)' }],
          { duration: 200, easing: 'ease-out' });
      }
      next.set(key, state);
      views.push({ text, spin, state });
    }
    states = next;
    resume();
  }

  doc.addEventListener('visibilitychange', resume);
  motion.addEventListener?.('change', () => {
    if (motion.matches) for (const state of states.values()) state.changed = -Infinity;
    resume();
  });
  return sync;
}
