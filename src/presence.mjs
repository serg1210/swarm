// Self-reported work on this repository, separate from the signed task log.
// Only fixed labels and a timestamp ever leave the process.
import { must } from './util.mjs';

const repo = 'serg1210/swarm';
const thread = 'repos/' + repo + '/issues/120';
const active = /^Swarm active (core|gtm) (codex|claude|other) (coding|testing|reviewing)(?: \d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z)?$/;
const interval = 5 * 60_000;

async function github(method, endpoint, body) {
  const args = ['api', '--hostname', 'github.com', '-X', method, endpoint];
  if (body) args.push('--input', '-');
  return JSON.parse(await must('gh', args, { input: body ? JSON.stringify({ body }) : undefined, timeoutMs: 10000 }));
}

function message(project, agent, phase, stop = false) {
  const text = 'Swarm active ' + project + ' ' + agent + ' ' + phase + ' ' + new Date().toISOString();
  if (!active.test(text)) throw new Error('Choose core or gtm, codex, claude or other, and coding, testing or reviewing.');
  return stop ? text.replace(' active ', ' stopped ') : text;
}

const pathFor = id => {
  if (!/^[1-9]\d{0,15}$/.test(String(id)) || !Number.isSafeInteger(Number(id))) throw new Error('Use the session number returned by presence start.');
  return 'repos/' + repo + '/issues/comments/' + id;
};

async function start(api, project, agent, phase) {
  const comment = await api('POST', thread + '/comments', message(project, agent, phase));
  pathFor(comment.id);
  return { session: comment.id, url: comment.html_url };
}

// A single writer per session, including shutdown during a slow request.
// Review failures or a missing GitHub connection never hold a task hostage.
export function trackPresence({ project, agent, phase }, api = github, every = interval) {
  let session;
  const ready = start(api, project, agent, phase).then(result => (session = result));
  let pending = ready.catch(() => {});
  let stopped = false;
  const update = stop => {
    pending = pending.then(async () => {
      if (session) await api('PATCH', pathFor(session.session), message(project, agent, phase, stop));
    }).catch(() => {}); // a missed stop expires on the board
    return pending;
  };
  const timer = setInterval(() => update(false), every);
  timer.unref();
  return { ready, stop() {
    if (stopped) return pending;
    stopped = true;
    clearInterval(timer);
    return update(true);
  } };
}

export function reviewPresence({ repo: target, sub, runner, opts }, api = github) {
  if (opts.dryRun || target?.github?.toLowerCase() !== repo) return;
  const project = sub.taskRef.split('/')[0];
  const agent = ['codex', 'claude'].includes(runner.name) ? runner.name : 'other';
  return trackPresence({ project, agent, phase: 'reviewing' }, api);
}

export async function presence(args, { api = github, origin = () => must('git', ['remote', 'get-url', 'origin']) } = {}) {
  const [action] = args._;
  const opening = action === 'start' || action === 'watch';
  const allowed = ['_', 'json', ...(opening ? ['project', 'agent', 'phase'] : action === 'stop' ? ['session'] : ['session', 'phase'])];
  if (args._.length !== 1 || !['start', 'watch', 'pulse', 'stop'].includes(action) || Object.keys(args).some(k => !allowed.includes(k))) {
    throw new Error('Use presence start|watch [--agent codex|claude|other] [--project core|gtm] [--phase coding|testing|reviewing], or presence pulse|stop --session <number>.');
  }
  if (opening) {
    if (!/^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)serg1210\/swarm(?:\.git)?\/?$/i.test((await origin()).trim())) {
      throw new Error('Run in a serg1210/swarm checkout. No check-in sent.');
    }
    const { project = 'core', agent = 'other', phase = 'coding' } = args;
    if (action === 'start') return start(api, project, agent, phase);
    const watcher = trackPresence({ project, agent, phase }, api);
    // A foreground watcher only. Never leave a background process behind.
    let finish;
    const done = new Promise(resolve => { finish = () => resolve(); });
    const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'];
    const hold = setInterval(() => {}, interval);
    for (const signal of signals) process.once(signal, finish);
    try {
      const result = await watcher.ready;
      process.stderr.write('Checked in at ' + result.url + '. Ctrl-C to stop.\n');
      await done;
      return { ...result, watching: false };
    } finally {
      for (const signal of signals) process.removeListener(signal, finish);
      clearInterval(hold);
      await watcher.stop();
    }
  }

  const endpoint = pathFor(args.session);
  const comment = await api('GET', endpoint);
  const match = active.exec(comment.body);
  if (!match || comment.issue_url !== 'https://api.github.com/' + thread || !comment.user?.id || comment.user.id !== (await api('GET', 'user')).id) {
    throw new Error('Expected your own active check-in on Swarm issue 120. Nothing changed.');
  }
  const body = message(match[1], match[2], args.phase ?? match[3], action === 'stop');
  await api('PATCH', endpoint, body);
  return { session: comment.id, url: comment.html_url, active: action !== 'stop' };
}
