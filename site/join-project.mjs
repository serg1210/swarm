import { resumeSelection } from './join-resume.mjs';
import { makeLauncher } from './join-launch.mjs';

export async function contribute(saved, rows, authorized, launch) {
  const target = resumeSelection(saved, rows);
  if (!target) return { state: 'unavailable' };
  if (authorized !== true) return { state: 'setup' };
  return launch({ ...target, authorized });
}

// A short-lived, one-task pairing supplied by the local CLI, never a URL from the page.
export function pairedLauncher(fragment, request, accepted) {
  const match = /^#pair=(\d{4,5})\.([a-f0-9]{64})$/.exec(fragment);
  if (!match || Number(match[1]) > 65535 || Number(match[1]) < 1024) return null;
  return makeLauncher(async choice => {
    const r = await request('http://127.0.0.1:' + match[1] + '/start', {
      method: 'POST', redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + match[2] },
      body: JSON.stringify(choice), signal: AbortSignal.timeout(60000), // time to answer the browser's local network prompt
    });
    if (r.status !== 202) return false;
    const { login } = await r.json();
    if (typeof login !== 'string' || !login) return false;
    accepted(login);
    return true;
  });
}
