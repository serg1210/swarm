import { validRef } from './target-command.mjs';

// Retain a stale choice as well. The panel offers an explicit reset if it was taken.
export function recommendedRef(id, state, preview, linked) {
  if (state.selected === id && state.pickedRef) return state.pickedRef;
  const { repo, ref } = linked || { repo: preview?.repo, ref: preview?.preview };
  return validRef(ref) && id === repo + '#' + ref.split('/')[0] ? ref : null;
}

async function loadDriver(doc) {
  const style = doc.createElement('link');
  style.rel = 'stylesheet';
  style.href = new URL('./vendor/driver.css', import.meta.url).href;
  const ready = new Promise((resolve, reject) => {
    style.onload = resolve;
    style.onerror = reject;
    doc.head.append(style);
  });
  try {
    const [{ driver }] = await Promise.all([import('./vendor/driver.mjs'), ready]);
    return driver;
  } catch (error) {
    style.remove();
    throw error;
  }
}

export function setupTour(doc, { load = loadDriver, prepare, start }) {
  const byId = id => doc.getElementById(id);
  const button = byId('tour');
  const status = byId('tour-status');
  const activity = byId('signals');
  let driver, tour;
  button.addEventListener('click', async () => {
    if (tour || button.disabled) return;
    status.textContent = '';
    button.disabled = true;
    const wasOpen = activity.open;
    let completed = false;
    const finish = () => {
      tour = null;
      if (!completed) {
        activity.open = wasOpen;
        button.focus();
      }
    };
    try {
      driver ??= await load(doc);
      prepare();
      // A refresh may replace the row. Resolve it by repository and project
      // every time, including when going back from the preview.
      const preview = byId('ask-ai')?.dataset;
      if (!preview || !validRef(preview.preview)) {
        status.textContent = 'No task is ready to preview. Check task availability below.';
        return;
      }
      const { repo, preview: ref } = preview;
      const id = repo + '#' + ref.split('/')[0];
      const contribute = () => byId('row-' + id)?.querySelector('[data-action="contribute"]');
      if (!contribute() || contribute().closest('[hidden]')) {
        status.textContent = 'Clear the project search to show the recommended task.';
        return;
      }
      tour = driver({
        animate: false, allowClose: true, showProgress: true,
        popoverClass: 'swarm-tour', prevBtnText: 'Back',
        disableActiveInteraction: false, onDestroyed: finish,
        doneBtnText: 'Start my first contribution',
        onDoneClick() {
          const current = byId('ask-ai')?.dataset;
          completed = current?.repo === repo && current.preview === ref;
          tour.destroy();
          if (completed) start(id, ref);
          else status.textContent = 'This task is no longer available. Check the project for open work.';
        },
        steps: [
          { element: contribute, popover: { title: 'Choose a project',
            description: 'Click Contribute to see one open task. You can review it before you use any AI quota.' } },
          { element: '#first-task', popover: { title: 'Preview your task',
            description: 'Copy the request to try it in Claude Code, Codex, Hermes or OpenCode. You decide whether to run it.' } },
          { element: '#signals', onHighlightStarted() { activity.open = true; },
            popover: { title: 'Follow the work',
              description: 'See what’s in progress and what shipped. Open your task setup next. Nothing runs until you approve.' } },
        ],
      });
      tour.drive();
    } catch {
      tour?.destroy();
      finish();
      status.textContent = 'Tour unavailable. Choose Contribute on a project with open tasks to preview one.';
    } finally {
      button.disabled = false;
    }
  });
  return () => tour;
}
