// Small shared helpers. No dependencies beyond the Node standard library.
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Several workers can write side by side on one machine, each in its own lane (SWARM_LANE=w1).
// A lane keeps its session, clones and held work under lanes/<name>, so two workers never share
// a checkout. The worker's key, the chosen projects and the run history stay in SWARM_ROOT, so
// every lane signs as the same worker. Without a lane the two are the same directory.
export const SWARM_ROOT = process.env.SWARM_HOME || path.join(os.homedir(), '.swarm');
export const LANE_NAME = /^[a-z0-9][a-z0-9-]{0,31}$/;
// An unusable name gives no lane here; main() refuses to run with one, so it never falls back
// to the shared directory unnoticed.
export const SWARM_LANE = LANE_NAME.test(process.env.SWARM_LANE || '') ? process.env.SWARM_LANE : '';
export const SWARM_HOME = SWARM_LANE ? path.join(SWARM_ROOT, 'lanes', SWARM_LANE) : SWARM_ROOT;

export function sha256(data) {
  return createHash('sha256').update(data).digest('hex');
}

export function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
};
// A place in a queue is a file that names its process. One whose process died, or that is older
// than any real turn lasts, is given up and removed.
const TURN_STALE_MS = 60 * 60_000;
function holdsTurn(file, pid) {
  let age;
  try {
    age = Date.now() - fs.statSync(file).mtimeMs;
  } catch {
    return false; // already gone
  }
  // No process named yet: the file is being written this moment.
  const held = Number.isInteger(pid) && pid > 0 ? alive(pid) && age < TURN_STALE_MS : age < 10_000;
  if (!held) fs.rmSync(file, { force: true });
  return held;
}
/**
 * The process a slot file names, or null when there is no such file. The holder may let go at any
 * moment, also between a look at the directory and this read: a slot that is gone is free.
 */
export function slotHolder(file) {
  try {
    return Number(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}
let turnSeq = 0;

/**
 * Lanes share one machine. `fn` waits its turn among them, first come first served, with at most
 * `slots` running at once. This is a throttle, not a guard: after `giveUpMs` of waiting `fn`
 * runs anyway, since work that runs slowly beats work that never runs.
 */
export async function inTurn(name, fn, { slots = 1, root = SWARM_ROOT, pollMs = 150, giveUpMs = 20 * 60_000, onWait } = {}) {
  const dir = ensureDir(path.join(root, 'lanes', '.turns', name));
  const ticket = `${String(Date.now()).padStart(14, '0')}-${process.pid}-${String(turnSeq++).padStart(6, '0')}.wait`;
  fs.writeFileSync(path.join(dir, ticket), '');
  const since = Date.now();
  let slot = null, told = false;
  try {
    for (;;) {
      const queue = fs.readdirSync(dir).filter((f) => f.endsWith('.wait')).sort().filter((f) => f === ticket || holdsTurn(path.join(dir, f), Number(f.split('-')[1])));
      // Only the head of the queue reaches for a slot, so nobody is overtaken.
      for (let n = 0; n < slots && !slot && queue[0] === ticket; n++) {
        const file = path.join(dir, `slot${n}`);
        const holder = slotHolder(file);
        if (holder !== null && holdsTurn(file, holder)) continue;
        try {
          fs.writeFileSync(file, String(process.pid), { flag: 'wx' });
          slot = file;
        } catch (err) {
          if (err.code !== 'EEXIST') throw err;
        }
      }
      if (slot || Date.now() - since > giveUpMs) break;
      if (!told && onWait) onWait();
      told = true;
      await new Promise((r) => setTimeout(r, pollMs));
    }
    fs.rmSync(path.join(dir, ticket), { force: true }); // the next in line is the head now
    return await fn();
  } finally {
    fs.rmSync(path.join(dir, ticket), { force: true });
    if (slot) fs.rmSync(slot, { force: true });
  }
}

/**
 * Remove a tree that agents or verify commands could write. Never throws, and refuses (with a
 * warning) any path not strictly inside Swarm's home or the temp folder, since some come from
 * JSON files on disk. A read-only directory left inside is made u+rwx with `chmod -R`, which never
 * follows symlinks below the top, and the removal is retried once.
 */
export function removeTree(dir) {
  const target = path.resolve(String(dir));
  const roots = [SWARM_HOME, os.tmpdir()].flatMap((r) => {
    try { return [path.resolve(r), fs.realpathSync(r)]; } catch { return [path.resolve(r)]; }
  });
  const inside = (root) => {
    const rel = path.relative(root, target);
    return rel !== '' && rel.split(path.sep)[0] !== '..' && !path.isAbsolute(rel);
  };
  if (target === path.parse(target).root || target === path.resolve(os.homedir()) || !roots.some(inside)) {
    warn(`Refusing to remove ${target}: it is outside Swarm's folders.`);
    return;
  }
  try {
    return fs.rmSync(target, { recursive: true, force: true });
  } catch {}
  try {
    // The top must be a real directory: chmod follows a symlink named on its command line.
    if (fs.lstatSync(target).isDirectory()) execFileSync('chmod', ['-R', 'u+rwx', '--', target], { stdio: 'ignore' });
  } catch {}
  try {
    fs.rmSync(target, { recursive: true, force: true });
  } catch (err) {
    warn(`Could not remove ${target} (${err.code || err.message}). Remove it yourself.`);
  }
}

export function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    if (fallback !== undefined && err.code === 'ENOENT') return fallback;
    throw new Error(`Cannot read ${file}: ${err.message}`);
  }
}

export function writeJson(file, value) {
  ensureDir(path.dirname(file));
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
}

// Every process that `pid` started, directly or through its children. pgrep, because `ps` cannot
// run inside the macOS sandbox, where this repository's own tests run when a volunteer verifies them.
// shortcut: a process whose parent already exited is not found; give run() its own process group if that matters.
function descendants(pid) {
  const found = [pid];
  for (let i = 0; i < found.length && found.length < 500; i++) {
    const children = String(spawnSync('pgrep', ['-P', String(found[i])], { timeout: 2000 }).stdout || '');
    found.push(...children.split('\n').map(Number).filter((child) => child > 1));
  }
  return found.slice(1);
}

/**
 * Run a command without a shell. Resolves with { code, stdout, stderr, timedOut, cut }.
 * Never rejects on a non-zero exit; callers decide what a failure means.
 */
export function run(cmd, args = [], opts = {}) {
  return SWARM_LANE && cmd === 'git' && reachesRemote(args) ? inTurn('git', () => runNow(cmd, args, opts)) : runNow(cmd, args, opts);
}

// Lanes talk to the remote one at a time. A cloud session's git proxy lets very few transfers for
// one repository run together and refuses them all when there are more, and a host that sees
// several clones at once from one login may slow them down. A clone of a local folder does not count.
const REMOTE_GIT = new Set(['fetch', 'push', 'clone', 'ls-remote', 'pull']);
function reachesRemote(args) {
  let at = 0;
  while (at < args.length && args[at].startsWith('-')) at += args[at] === '-c' || args[at] === '-C' ? 2 : 1;
  if (!REMOTE_GIT.has(args[at])) return false;
  const source = args.slice(at + 1).find((a) => !a.startsWith('-'));
  return !(args[at] === 'clone' && source && fs.existsSync(source));
}

function runNow(cmd, args = [], opts = {}) {
  const { cwd, env, input, timeoutMs = 0, maxBuffer = 8 * 1024 * 1024, onStdout, onSpawn } = opts;
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] });
    if (onSpawn) onSpawn(child);
    // Decoded as one stream: a character that arrives split between two pieces is still that character.
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let cut = false; // some output was dropped, so what is returned is not all the command printed
    const cap = (buf, chunk) => {
      if (buf.length < maxBuffer) return buf + chunk;
      cut = true;
      return buf;
    };
    let late = ''; // the end of output that went over the limit: a test run's summary comes last
    child.stdout.on('data', (s) => {
      if (stdout.length >= maxBuffer) late = (late + s).slice(-256 * 1024);
      stdout = cap(stdout, s);
      if (onStdout) onStdout(s, child);
    });
    child.stderr.on('data', (d) => (stderr = cap(stderr, d)));
    // A command can exit before reading all its input. Keep its actual exit
    // status and diagnostics, but surface unrelated failures writing to stdin.
    let inputError;
    child.stdin.on('error', err => {
      if (err.code !== 'EPIPE' && err.code !== 'ECONNRESET') return reject(err);
      inputError = err;
    });
    const timer = timeoutMs
      ? setTimeout(() => {
          timedOut = true;
          // The command's own children go too: left running, they hold its output open and this never returns.
          // Only while it runs: once it has exited, its number may belong to another program.
          const started = child.exitCode === null && child.signalCode === null ? descendants(child.pid) : [];
          child.kill('SIGKILL');
          for (const pid of started) try { process.kill(pid, 'SIGKILL'); } catch { /* already gone */ }
          // One that outlived its parent is not found above. Stop reading, so the limit still ends the wait.
          setTimeout(() => { child.stdout.destroy(); child.stderr.destroy(); }, 1000).unref();
        }, timeoutMs)
      : null;
    child.on('error', (err) => {
      if (timer) clearTimeout(timer);
      if (cmd === 'gh' && err.code === 'ENOENT') return reject(new Error('GitHub repositories need the `gh` CLI (https://cli.github.com), signed in.'));
      reject(new Error(`Failed to start ${cmd}: ${err.message}`));
    });
    child.on('close', (code) => {
      if (timer) clearTimeout(timer);
      // Even a zero exit cannot confirm success if we failed to send the input.
      if (inputError && code === 0 && !timedOut) return reject(new Error(`Could not send input to ${cmd}: ${inputError.message}`));
      resolve({ code: code ?? 1, stdout: late ? stdout + '\n[output over the limit was cut here]\n' + late : stdout, stderr, timedOut, cut });
    });
    if (input !== undefined) child.stdin.write(input);
    child.stdin.end();
  });
}

/** Like run(), but throws when the command exits non-zero, or printed more than was kept: a caller reads the answer as whole. */
export async function must(cmd, args = [], opts = {}) {
  const res = await run(cmd, args, opts);
  if (res.code !== 0) {
    // gh exits 4 when it needs a login; the raw command line only confuses a newcomer.
    if (cmd === 'gh' && res.code === 4) throw new Error('GitHub CLI is not signed in. Run `gh auth login`, then retry.');
    // An expired or revoked token exits 1 instead.
    if (cmd === 'gh' && /HTTP 401/.test(res.stderr)) throw new Error('GitHub CLI login has expired. Run `gh auth login`, then retry.');
    const detail = (res.stderr || res.stdout).trim().split('\n').slice(-6).join('\n');
    throw new Error(`${cmd} ${args.join(' ')} failed (exit ${res.code})\n${detail}`);
  }
  if (res.cut) throw new Error(`${cmd} ${args.join(' ').slice(0, 200)} printed more than Swarm keeps, so its answer is incomplete`);
  return res.stdout;
}

export async function which(bin) {
  const res = await run('/usr/bin/env', ['which', bin]).catch(() => ({ code: 1, stdout: '' }));
  return res.code === 0 ? res.stdout.trim() : null;
}

/**
 * Glob match supporting `*` (within a path segment), `**` (across segments) and `?`.
 * A pattern ending in `/` matches everything below that directory.
 */
export function globToRegExp(glob) {
  const g = glob.endsWith('/') ? glob + '**' : glob;
  return new RegExp(`^${globBody(g)}$`);
}

// Converts glob text to a regex source. `{a,b}` is alternation (not nestable);
// a `{` without a closing `}` is literal, as is a `{` nested inside a group.
function globBody(g) {
  let re = '';
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '{') {
      const end = g.indexOf('}', i);
      if (end !== -1) {
        re += `(?:${g.slice(i + 1, end).split(',').map(globBody).join('|')})`;
        i = end;
      } else {
        re += '\\{';
      }
    } else if (c === '*') {
      if (g[i + 1] === '*') {
        i++;
        if (g[i + 1] === '/') {
          i++;
          re += '(?:.*/)?';
        } else {
          re += '.*';
        }
      } else {
        re += '[^/]*';
      }
    } else if (c === '?') {
      re += '[^/]';
    } else {
      re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
  }
  return re;
}

export function matchesAny(file, globs = []) {
  return globs.some((g) => globToRegExp(g).test(file));
}

/**
 * Parse a markdown file with a `---` frontmatter block.
 * Values are JSON when they parse as JSON (arrays, numbers, quoted strings), else plain strings.
 */
export function parseFrontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) return { meta: {}, body: text };
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const raw = line.slice(idx + 1).trim();
    try {
      meta[key] = JSON.parse(raw);
    } catch {
      meta[key] = raw;
    }
  }
  return { meta, body: m[2].trim() };
}

/** Deterministic JSON: object keys sorted recursively. Used for signing. */
export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .filter((k) => value[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

export function tail(text, lines = 40) {
  return text.trim().split('\n').slice(-lines).join('\n');
}

/** The end of an agent's output, at most 40 lines and 4 KB, kept locally in case the run fails. */
export const keepTail = (text) => tail(String(text || ''), 40).slice(-4096);

const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code) => (s) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : String(s));
export const c = {
  dim: paint('2'),
  bold: paint('1'),
  green: paint('32'),
  red: paint('31'),
  yellow: paint('33'),
  cyan: paint('36'),
};

let sink = (line) => process.stdout.write(line + '\n');

/** Redirect all progress output. Returns the previous sink so it can be restored. */
export function setLogSink(fn) {
  const prev = sink;
  sink = fn;
  return prev;
}

export function log(msg = '') {
  sink(String(msg));
}
// Progress lines can be sent somewhere other than results, so `--json` output stays parseable.
let progressSink = null;
export function setProgressSink(fn) {
  progressSink = fn;
}
const progress = (line) => (progressSink ? progressSink(line) : log(line));

export const step = (msg) => progress(`${c.cyan('›')} ${msg}`);
export const ok = (msg) => progress(`${c.green('✓')} ${msg}`);
export const warn = (msg) => progress(`${c.yellow('!')} ${msg}`);
export const fail = (msg) => progress(`${c.red('✗')} ${msg}`);

export function fmtUsd(n) {
  return `$${(n || 0).toFixed(2)}`;
}

export function fmtDuration(ms) {
  const s = Math.round(ms / 1000);
  if (s < 90) return `${s}s`;
  const m = Math.round(s / 60);
  if (m < 90) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 48 ? `${h}h ${m % 60}m` : `${Math.floor(h / 24)}d ${h % 24}h`;
}
