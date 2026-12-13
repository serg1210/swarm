// Self-reported work on this repository, separate from the signed task log.
// Only fixed labels and a timestamp ever leave the process.
import { spawn } from 'node:child_process';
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
export function trackPresence({ project, agent, phase, foreground = false }, api = github) {
  let session, retryAfter = Infinity, lostReply = false;
  async function open() {
    retryAfter = Infinity;
    try {
      session = await start(api, project, agent, phase);
      return session;
    } catch (error) {
      const reason = String(error?.message || '');
      // A refused connection or failed lookup cannot have created a comment.
      // For an ambiguous connection error allow only one replacement, after
      // any earlier signal has expired. Never guess an unknown comment ID.
      if (!/HTTP \d{3}/i.test(reason)) {
        if (/\b(ENOTFOUND|ECONNREFUSED|ENETUNREACH|EAI_AGAIN|no such host|connection refused|network is unreachable)\b/i.test(reason)) {
          retryAfter = Date.now();
        } else if (!lostReply && /error connecting to api\.github\.com\b|connection reset by peer|ETIMEDOUT/i.test(reason)) {
          lostReply = true;
          retryAfter = Date.now() + 15 * 60_000;
        }
      }
      throw error;
    }
  }
  const ready = open();
  let pending = ready.catch(() => {});
  let stopped = false;
  const update = stop => {
    pending = pending.then(async () => {
      if (!session && !stopped && !stop && Date.now() >= retryAfter) return open();
      if (session) await api('PATCH', pathFor(session.session), message(project, agent, phase, stop));
    }).catch(() => {}); // a missed stop expires on the board
    return pending;
  };
  const timer = setInterval(() => update(false), interval);
  if (!foreground) timer.unref();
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

// Opt in by launching the interactive agent here. No shell, prompts or arbitrary
// arguments. Keep its terminal attached and end this session when the child exits.
async function runAgent({ project, agent, phase }, api, launch) {
  if (!['codex', 'claude'].includes(agent)) throw Error('Choose --agent codex or --agent claude.');
  if (process.env.SWARM_PRESENCE_ACTIVE === '1') throw Error('A parent session is already reporting activity.');
  message(project, agent, phase);
  const child = launch(agent, [], { stdio: 'inherit', shell: false, env: { ...process.env, SWARM_PRESENCE_ACTIVE: '1' } });
  let watcher;
  const forward = () => child.kill('SIGTERM');
  const hangup = () => child.kill('SIGHUP');
  const interrupt = () => child.kill('SIGINT');
  process.once('SIGTERM', forward);
  process.once('SIGHUP', hangup);
  process.once('SIGINT', interrupt);
  try {
    const code = await new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('spawn', () => {
        watcher = trackPresence({ project, agent, phase }, api);
        watcher.ready.catch(() => process.stderr.write('Check-in unavailable. The agent can continue locally.\n'));
      });
      child.once('exit', (code, signal) => resolve(code ?? (signal === 'SIGINT' ? 130 : 1)));
    });
    if (code) process.exitCode = code;
    return { agent, code, watching: false };
  } finally {
    process.removeListener('SIGTERM', forward);
    process.removeListener('SIGHUP', hangup);
    process.removeListener('SIGINT', interrupt);
    await watcher?.stop();
  }
}

export async function presence(args, { api = github, launch = spawn, origin = () => must('git', ['remote', 'get-url', 'origin']) } = {}) {
  const [action] = args._;
  const opening = ['start', 'watch', 'run'].includes(action);
  const allowed = ['_', 'json', ...(opening ? ['project', 'agent', 'phase'] : action === 'stop' ? ['session'] : ['session', 'phase'])];
  if (args._.length !== 1 || !opening && !['pulse', 'stop'].includes(action) || Object.keys(args).some(k => !allowed.includes(k))) {
    throw new Error('Use presence run|start|watch [--agent codex|claude|other] [--project core|gtm] [--phase coding|testing|reviewing], or presence pulse|stop --session <number>.');
  }
  if (opening) {
    if (!/^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)serg1210\/swarm(?:\.git)?\/?$/i.test((await origin()).trim())) {
      throw new Error('Run in a serg1210/swarm checkout. No check-in sent.');
    }
    const { project = 'core', agent = 'other', phase = 'coding' } = args;
    if (action === 'run') return runAgent({ project, agent, phase }, api, launch);
    if (action === 'start') return start(api, project, agent, phase);
    const watcher = trackPresence({ project, agent, phase, foreground: true }, api);
    // A foreground watcher only. Never leave a background process behind.
    let finish;
    const done = new Promise(resolve => { finish = () => resolve(); });
    const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'];
    for (const signal of signals) process.once(signal, finish);
    try {
      const result = await watcher.ready;
      process.stderr.write('Checked in at ' + result.url + '. Ctrl-C to stop.\n');
      await done;
      return { ...result, watching: false };
    } finally {
      for (const signal of signals) process.removeListener(signal, finish);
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
