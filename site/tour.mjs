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

export function setupTour(doc, load = loadDriver) {
  const button = doc.getElementById('tour');
  const status = doc.getElementById('tour-status');
  let driver, active = false;
  const finish = () => {
    active = false;
    button.focus();
  };
  button.addEventListener('click', async () => {
    if (active || button.disabled) return;
    status.textContent = '';
    button.disabled = true;
    try {
      driver ??= await load(doc);
      const tour = driver({
        animate: false, allowClose: true, showProgress: true,
        disableActiveInteraction: true, onDestroyed: finish,
        steps: [
          { element: '#rows', popover: { title: 'Choose a project',
            description: 'Look for Contribute to find open work. Explore work opens a public project for browsing.' } },
          { element: '#first-task', popover: { title: 'Preview a task',
            description: 'If a task is available, copy the request into Claude Code or Codex. Review the plan before you approve a run.' } },
          { element: '#signals > summary', popover: { title: 'Follow the work',
            description: 'Open activity to see what agents are working on and which pull requests are ready for review.' } },
        ],
      });
      button.disabled = false;
      active = true;
      tour.drive();
    } catch {
      button.disabled = false;
      status.textContent = 'Tour unavailable. Choose Contribute on a project with open tasks to preview one.';
      finish();
    }
  });
  return () => active;
}
