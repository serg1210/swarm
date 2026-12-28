// Provide immediate placement while the optional, self-hosted bundle loads.
// One invocation owns one preview, including updates after a live board refresh.
export function followTip(anchor, tip, paper, dismiss, load = () => import('./vendor/floating.mjs')) {
  const { documentElement: root, defaultView: view } = tip.ownerDocument;
  // An anchor can ask for the space above it, so the preview leaves the control below it reachable.
  const top = anchor.dataset?.side === 'top';
  let closed = false, generation = 0, stop;
  function cleanup() {
    if (closed) return;
    closed = true;
    stop?.();
    delete tip.dataset.positioner;
  }
  function close() {
    cleanup();
    dismiss();
  }
  function fallback() {
    if (closed) return;
    const r = anchor.getBoundingClientRect();
    const { clientWidth: width, clientHeight: height } = root;
    if (!r.width || r.bottom <= 0 || r.top >= height || r.right <= 0 || r.left >= width) return close();
    const above = r.top, below = height - r.bottom;
    paper.style.maxHeight = Math.max(0, Math.max(above, below) - 24) + 'px';
    const x = r.left + (r.width - tip.offsetWidth) / 2;
    const fits = top ? above < tip.offsetHeight && below > above : below >= tip.offsetHeight || below >= above;
    const y = fits ? r.bottom : r.top - tip.offsetHeight;
    tip.style.left = Math.max(12, Math.min(x, width - tip.offsetWidth - 12)) + 'px';
    tip.style.top = Math.max(0, Math.min(y, height - tip.offsetHeight)) + 'px';
  }
  function useFallback() {
    if (closed) return;
    generation++;
    stop?.();
    tip.dataset.positioner = 'fallback';
    view.addEventListener('scroll', fallback, { passive: true, capture: true });
    view.addEventListener('resize', fallback);
    stop = () => {
      view.removeEventListener('scroll', fallback, { capture: true });
      view.removeEventListener('resize', fallback);
    };
    fallback();
  }
  useFallback();
  if (!closed) load().then(({ computePosition, autoUpdate, flip, shift, size, hide }) => {
    if (closed) return;
    stop();
    async function update() {
      if (closed) return;
      const id = ++generation;
      const current = () => !closed && id === generation;
      try {
        const pos = await computePosition(anchor, tip, {
          strategy: 'fixed', placement: top ? 'top' : 'bottom',
          middleware: [
            flip({ padding: 8, crossAxis: false }),
            shift({ padding: 12 }),
            size({ padding: 8, apply({ availableHeight }) {
              // Reserve the preview's 8px hover bridge on each side.
              if (current()) paper.style.maxHeight = Math.max(0, availableHeight - 16) + 'px';
            } }),
            hide(),
          ],
        });
        if (!current()) return;
        if (!anchor.isConnected || pos.middlewareData.hide?.referenceHidden) return close();
        tip.style.left = pos.x + 'px';
        tip.style.top = pos.y + 'px';
        tip.dataset.positioner = 'floating';
      } catch {
        if (current()) useFallback();
      }
    }
    stop = autoUpdate(anchor, tip, () => queueMicrotask(update));
  }).catch(useFallback);
  return cleanup;
}
