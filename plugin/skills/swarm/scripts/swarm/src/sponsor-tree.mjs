// Sponsored work never checks out repository-controlled files into a Git working copy.
// Only the object store sees Git. The verifier gets a new, disposable export per step.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { git, runVerify } from './verify.mjs';
import { sha256 } from './util.mjs';
import { detectVerify, validateRepo } from './sponsor.mjs';

const MAX_BYTES = 32 * 1024 * 1024;
const MAX_TEXT = 64 * 1024;
const env = {
  PATH: process.env.PATH, LANG: 'C', HOME: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null', GIT_TERMINAL_PROMPT: '0', GIT_NO_REPLACE_OBJECTS: '1',
  GIT_ALLOW_PROTOCOL: 'https', GIT_LFS_SKIP_SMUDGE: '1',
};
const oid = (s) => typeof s === 'string' && /^[0-9a-f]{40}$/.test(s);

// The normal Git helper collects UTF-8 strings. Use binary I/O here so a PNG or
// a split multibyte character cannot silently change an export or signed patch.
function bytes(dir, args, input) {
  const r = spawnSync('git', ['-c', 'core.hooksPath=/dev/null', ...args], {
    cwd: dir, env, input, maxBuffer: MAX_BYTES + 1024 * 1024, timeout: 30000,
  });
  if (r.error || r.status !== 0) throw new Error('Cannot read or construct the pinned Git tree (' + args[0] + ').');
  return r.stdout;
}

export async function fetchBase(dir, { repo, base }) {
  validateRepo(repo);
  if (!oid(base)) throw new Error('Expected a full commit ID.');
  fs.mkdirSync(dir, { mode: 0o700 });
  await git(dir, ['init', '--bare', '--template=', '--quiet'], { env });
  // Honour managed network routes just for the public download. No user Git
  // configuration, credential helpers or proxy variables enter the verifier.
  const proxy = Object.fromEntries(Object.entries(process.env).filter(([key]) => /^(https?|all|no)_proxy$/i.test(key)));
  await git(dir, ['-c', 'fetch.fsckObjects=true', '-c', 'http.followRedirects=false',
    'fetch', '--quiet', '--no-tags', '--no-recurse-submodules', '--depth=1',
    'https://github.com/' + repo + '.git', base], { env: { ...env, ...proxy }, timeoutMs: 90000 });
}

function text(data, submitted = false) {
  if (data.includes(0) || data.length > MAX_TEXT) throw new Error('Expected text of at most 64 KiB.');
  const content = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data);
  // Patches are printed to terminals: no escape sequences, and no lone CR that hides the rest of a line.
  if (/[^\P{Cc}\t\n\f\r]|\r(?!\n)/u.test(content)) {
    throw new Error('Text may not contain control characters other than tab, form feed and line breaks.');
  }
  // Trojan Source: the agent may not reorder how its code displays. Base files may use them.
  if (submitted && /\p{Bidi_Control}/u.test(content)) throw new Error('Submitted text may not contain bidirectional controls.');
  return content;
}

function entries(dir, tree) {
  if (!oid(tree)) throw new Error('Invalid tree ID.');
  const result = new Map();
  let total = 0;
  const listing = new TextDecoder('utf-8', { fatal: true }).decode(bytes(dir, ['ls-tree', '-rlz', tree]));
  for (const row of listing.split('\0').filter(Boolean)) {
    const match = /^(100644|100755) blob ([a-f0-9]{40}) +([0-9]+)\t(.+)$/.exec(row);
    if (!match) throw new Error('Only regular files are supported. Links and submodules are refused.');
    const [, mode, hash, length, file] = match;
    if (file.length > 1000 || /[\p{Cc}\p{Bidi_Control}\\:]/u.test(file) ||
        file.split('/').some((p) => !p || p === '.' || p === '..' || /^\.git[ .]*$/i.test(p))) {
      throw new Error('Unsupported Git path.');
    }
    total += +length;
    if (result.size >= 5000 || total > MAX_BYTES) throw new Error('Tree exceeds 5,000 files or 32 MiB.');
    result.set(file, { hash, mode, length: +length });
  }
  if (!result.size) throw new Error('Cannot verify an empty tree.');
  const batch = bytes(dir, ['cat-file', '--batch'], [...result.values()].map((e) => e.hash + '\n').join(''));
  let at = 0;
  for (const e of result.values()) {
    const header = e.hash + ' blob ' + e.length + '\n';
    if (batch.toString('ascii', at, at + header.length) !== header) throw new Error('Incomplete Git object.');
    at += header.length;
    e.data = batch.subarray(at, at + e.length);
    at += e.length;
    if (batch[at++] !== 10) throw new Error('Incomplete Git blob.');
  }
  return result;
}

export function baseFiles(dir, { base, paths }, { tree, checks }) {
  if (!oid(base) || bytes(dir, ['rev-parse', '--verify', base + '^{tree}']).toString().trim() !== tree) {
    throw new Error('Base does not match the approved tree.');
  }
  const files = entries(dir, tree);
  const markers = Object.create(null);
  for (const [file, { data }] of files) markers[file] = file === 'package.json' ? data.toString('utf8') : '';
  if (!isDeepStrictEqual(detectVerify(markers), checks)) throw new Error('The base test commands changed.');
  const names = new Set([...files.keys()].map((p) => p.toLowerCase()));
  return paths.map((file) => {
    if (!files.has(file) && names.has(file.toLowerCase())) throw new Error('File name case mismatch.');
    return { path: file, content: files.has(file) ? text(files.get(file).data) : null };
  });
}

export function buildCandidate(dir, { paths }, { tree }, changes) {
  if (!oid(tree) || !Array.isArray(changes) || !changes.length || changes.length > paths.length) {
    throw new Error('Provide one or more approved text changes.');
  }
  const files = entries(dir, tree);
  const seen = new Set();
  bytes(dir, ['read-tree', tree]);
  for (const change of changes) {
    const file = change?.path;
    if (!paths.includes(file) || seen.has(file) || typeof change.content !== 'string' ||
        Object.keys(change).some((k) => !['path', 'content'].includes(k))) {
      throw new Error('Expected unique approved paths and complete text contents.');
    }
    seen.add(file);
    const data = Buffer.from(change.content);
    if (text(data, true) !== change.content) throw new Error('Invalid UTF-8 content.');
    const hash = bytes(dir, ['hash-object', '-w', '--stdin'], data).toString().trim();
    bytes(dir, ['update-index', '--add', '--cacheinfo', files.get(file)?.mode || '100644', hash, file]);
  }
  const candidate = bytes(dir, ['write-tree']).toString().trim();
  const diff = ['diff', '--no-ext-diff', '--no-textconv', '--no-renames', '--no-color'];
  const stat = bytes(dir, [...diff, '--numstat', '-z', tree, candidate]).toString().split('\0').filter(Boolean);
  let lines = 0;
  const changed = stat.map((row) => {
    const [added, removed, file] = row.split('\t');
    if (!seen.has(file) || !/^\d+$/.test(added) || !/^\d+$/.test(removed)) {
      throw new Error('Unexpected or binary file in candidate.');
    }
    lines += Number(added) + Number(removed);
    return file;
  });
  if (!changed.length || lines > 1000) throw new Error('Expected a non-empty patch of at most 1,000 changed lines.');
  const patch = bytes(dir, [...diff, '--binary', '--full-index', tree, candidate]);
  return { tree: candidate, changed, lines, patch, patchSha256: sha256(patch) };
}

export async function checkTree(dir, tree, checks, image, verify = runVerify) {
  if (!/^sha256:[0-9a-f]{64}$/.test(image) || !checks?.length) throw new Error('Missing approved checks or image ID.');
  const files = entries(dir, tree);
  const results = [];
  for (const step of checks) {
    const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-export-'));
    try {
      for (const [name, { data, mode }] of files) {
        const file = path.join(workDir, name);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, data, { flag: 'wx', mode: mode === '100755' ? 0o755 : 0o644 });
      }
      const project = { verify: [step], sandbox: { image, localOnly: true, network: false } };
      const result = await verify(project, { verify: [] }, { workDir, sandbox: 'docker' });
      const check = result.results[0];
      if (!result.ok || result.results.length !== 1 || check?.exit !== 0 || check.name !== step.name || check.run !== step.run) {
        const error = new Error('Sandbox check failed: ' + step.run + '. Check the image, dependencies and code.');
        throw Object.assign(error, { checkFailed: true });
      }
      results.push({ name: step.name, run: step.run, exit: check.exit, outputSha256: check.outputSha256 });
    } finally {
      fs.rmSync(workDir, { recursive: true, force: true });
    }
  }
  return results;
}
