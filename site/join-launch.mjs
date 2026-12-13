import { targetCommand } from './target-command.mjs';

export function makeLauncher(send) {
  const pending = new Map();
  return async choice => {
    if (choice?.authorized !== true) return { state: 'setup' };
    if (!targetCommand(choice)) return { state: 'fallback' };
    const { repo, ref, runner } = choice;
    const key = [repo.toLowerCase(), ref, runner].join('|');
    if (!pending.has(key)) {
      const call = Promise.resolve().then(() => send({ repo, ref, runner }))
        .then(ok => ({ state: ok === true ? 'sent' : 'fallback' }), () => ({ state: 'fallback' }))
        .finally(() => pending.delete(key));
      pending.set(key, call);
    }
    return pending.get(key);
  };
}
