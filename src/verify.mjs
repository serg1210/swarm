// Verification of a contribution: a policy check on the diff, then the project's verify
// commands inside the sandbox. The same code runs on the volunteer's machine before
// submitting, on a reviewer's machine, and in CI. Nobody's word is taken for it.
import os from 'node:os';
import { must, run, sha256, tail, matchesAny, inTurn, step, SWARM_LANE } from './util.mjs';
import { protectedGlobs, verifySteps } from './project.mjs';
import { runSandboxed } from './sandbox.mjs';
import { isManifest, dependencyChanges, checkPractices } from './practices.mjs';

export const git = (cwd, args, opts = {}) =>
  // No hooks, and no replace refs: a submission's own code could add one to swap what Swarm reads.
  // Every diff lists submodules: a submission's own .gitmodules can say `ignore = all`, which hides one.
  must('git', ['--no-replace-objects', '-c', 'core.hooksPath=/dev/null', '-c', 'core.quotepath=off',
    ...(args[0] === 'diff' ? ['diff', '--ignore-submodules=none', ...args.slice(1)] : args)], { cwd, ...opts });

/** Files changed between two commits (or base and the index when `head` is null). */
export async function diffSummary(cwd, base, head = null) {
  const range = head ? [base, head] : ['--cached', base];
  const numstat = await git(cwd, ['diff', '--numstat', '--no-renames', ...range]);
  const raw = await git(cwd, ['diff', '--raw', '--no-renames', ...range]);
  const modes = new Map();
  for (const line of raw.split('\n').filter(Boolean)) {
    const [meta, file] = line.split('\t');
    modes.set(file, meta.split(' ')[1]);
  }
  const files = numstat
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [added, removed, file] = line.split('\t');
      return {
        file,
        added: added === '-' ? 0 : Number(added),
        removed: removed === '-' ? 0 : Number(removed),
        binary: added === '-',
        mode: modes.get(file) || '',
      };
    });
  const patch = await git(cwd, ['diff', '--no-renames', '--binary', ...range], { maxBuffer: 64 * 1024 * 1024 });
  return { files, lines: files.reduce((n, f) => n + f.added + f.removed, 0), bytes: Buffer.byteLength(patch), opaque: /[\0\uFFFD]/.test(patch), sha256: sha256(patch) };
}

/** Returns a list of human-readable violations; empty means the diff is allowed. */
export function checkPolicy(diff, project, task) {
  const problems = [];
  if (diff.files.length === 0) problems.push('the change is empty');
  const protect = protectedGlobs(project);
  for (const f of diff.files) {
    if (matchesAny(f.file, protect)) problems.push(`${f.file} is protected and cannot be changed by a contribution`);
    else if (!matchesAny(f.file, task.paths)) problems.push(`${f.file} is outside the paths this task may touch (${task.paths.join(', ')})`);
    // Git puts a name with a quote, a tab or a line break in quotes, and no glob here would match that form.
    if (f.file.startsWith('"')) problems.push(`${f.file} has characters a file name here cannot have; rename it`);
    if (f.mode === '120000') problems.push(`${f.file} is a symlink; symlinks are not accepted`);
    if (f.mode === '160000') problems.push(`${f.file} is a submodule; submodules are not accepted`);
  }
  const { maxFilesChanged, maxDiffLines } = project.limits;
  if (diff.files.length > maxFilesChanged) problems.push(`${diff.files.length} files changed; the limit is ${maxFilesChanged}`);
  if (diff.lines > maxDiffLines) problems.push(`${diff.lines} lines changed; the limit is ${maxDiffLines}`);
  return problems;
}

// Checks that run side by side on one machine slow each other down until a step passes its time
// limit and good work fails. So lanes verify in turn: one at a time on a small machine.
const VERIFY_SLOTS = Math.max(1, Math.floor(os.availableParallelism() / 4));

/** Run every verify step. Stops at the first failure. */
export async function runVerify(project, task, opts) {
  if (!SWARM_LANE) return runSteps(project, task, opts);
  return inTurn('verify', () => runSteps(project, task, opts), {
    slots: VERIFY_SLOTS,
    onWait: () => step('Waiting for another lane to finish its checks: lanes on one machine verify in turn'),
  });
}

async function runSteps(project, task, { workDir, sandbox, onStep }) {
  const results = [];
  for (const s of verifySteps(project, task)) {
    const started = Date.now();
    if (onStep) onStep(s);
    // The declared command runs as written, once. Failing tests are read from whatever it prints.
    const res = await runSandboxed(s.run, { workDir, mode: sandbox, project, timeoutMs: (s.timeoutSec || 300) * 1000 });
    const output = `${res.stdout}\n${res.stderr}`;
    // Both readers, joined: in Node's default output a test's own text is printed as it is, so
    // TAP-looking lines there must add to the real list, never stand in for it.
    const failures = [tapFailures(output), specFailures(output)].filter(Boolean).join('\n');
    results.push({
      name: s.name,
      run: s.run,
      exit: res.timedOut ? 124 : res.code,
      ms: Date.now() - started,
      outputSha256: sha256(output),
      tail: tail(output, 60),
      // With output dropped, a failure may be missing from the list. This first line is not a test
      // result, so the list neither proves a drafted check nor parks a task.
      failures: res.cut && failures ? '# some output was dropped, so this list may be incomplete\n' + failures : failures,
    });
    if (res.code !== 0 || res.timedOut) break;
  }
  const expected = verifySteps(project, task).length;
  return { ok: results.length === expected && results.every((r) => r.exit === 0), results };
}

// Read the actual Git blobs. NUL delimiters preserve tabs and newlines in paths.
// Only a status of A or D means a side is missing. A read error stops the check.
export async function practiceInputs(cwd, base, head = null) {
  const range = head ? [base, head] : ['--cached', base];
  const raw = await git(cwd, ['diff', '--name-status', '-z', '--no-renames', ...range, '--']);
  const fields = raw.split('\0');
  if (raw.length >= 8 * 1024 * 1024 || fields.pop() !== '' || fields.length % 2) throw new Error('Incomplete manifest diff');
  const before = Object.create(null), after = Object.create(null), files = [];
  const read = async spec => {
    const maxBuffer = 2 * 1024 * 1024;
    const text = await git(cwd, ['cat-file', 'blob', spec], { maxBuffer });
    if (text.length >= maxBuffer) throw new Error('Manifest too large for practice checks');
    return text;
  };
  for (let i = 0; i < fields.length; i += 2) {
    const status = fields[i], file = fields[i + 1];
    files.push(file);
    if (!isManifest(file)) continue;
    if (status !== 'A') before[file] = await read(base + ':' + file);
    if (status !== 'D') after[file] = await read((head || '') + ':' + file);
  }
  return { files, before, after };
}

export async function practiceReport(cwd, { base, work, task }, lookup) {
  const inputs = await practiceInputs(cwd, base, work);
  const changes = dependencyChanges(inputs);
  const registry = lookup ? await lookup(changes) : {};
  return checkPractices({ changes, files: inputs.files, task, registry });
}

/** Each TAP `not ok` line with its error, location and values, so a failing test is named even when the tail misses it. */
export function tapFailures(output, max = 10) {
  const out = [];
  let block = null, keyIndent = 0, keep = false;
  for (const line of output.split('\n')) {
    const indent = line.search(/\S/);
    if (/^\s*not ok \d+ /.test(line)) {
      if (out.length >= max) break;
      out.push((block = [line]));
      keyIndent = indent + 2;
    } else if (block) {
      if (indent >= 0 && indent < keyIndent) block = null; // the YAML block ended
      else {
        if (indent === keyIndent) keep = /^\s*(error|location|expected|actual|code):/.test(line);
        // Locations keep the file and its folder: the absolute path names the machine's user, and notes are public.
        if (keep && block.length < 30) block.push(line.replace(/^(\s*location: ')[^']*?([^/']+\/[^/']+')$/, '$1$2'));
      }
    }
  }
  return out.map((b) => b.join('\n')).join('\n');
}

/**
 * The same, read from Node's default output, which Node 23 and later print unless asked for TAP:
 * each entry of its closing "failing tests" list, written as a TAP block so one reader serves both.
 * Durations and stack frames are left out: they differ between runs and name the machine's paths.
 */
export function specFailures(output, max = 10) {
  const out = [];
  // Every list in the output counts, so text printed by the code under test can add entries but hide none.
  for (const list of output.replace(/\x1b\[[0-9;]*m/g, '').split(/^✖ failing tests:$/m).slice(1)) {
    for (const entry of list.split(/^test at /m).slice(1)) {
      const [location, title = '', ...rest] = entry.split('\n');
      const name = /^✖ (.*?)(?: \([\d.]+ms\))?$/.exec(title);
      if (!name) continue;
      if (out.length >= max) return out.map((b) => b.join('\n')).join('\n');
      // The entry is the indented lines that follow; the message ends where the stack begins.
      const end = rest.findIndex((line) => line && !line.startsWith('  '));
      const body = end < 0 ? rest : rest.slice(0, end);
      const stack = body.findIndex((line) => /^\s+at /.test(line));
      const block = ['not ok ' + (out.length + 1) + ' - ' + name[1], "  location: '" + location.trim().replace(/^.*?([^/]+\/[^/]+)$/, '$1') + "'", '  error: |-'];
      for (const line of body.slice(0, stack < 0 ? body.length : stack)) {
        if (line.trim() && block.length < 30) block.push('  ' + line.trimEnd().replace(/ \([\d.]+ms\)$/, '')); // a name can span lines
      }
      // The error's own properties follow its last stack frame, one level in. Lines that look the same
      // inside the message, or inside a wrapped cause, are not this error's.
      const last = body.findLastIndex((line) => /^ {6}at /.test(line));
      for (const line of last >= 0 && body[last].endsWith(' {') ? body.slice(last + 1) : []) {
        const value = /^ {4}(code|actual|expected): (.*?),?$/.exec(line);
        if (value && block.length < 30) block.push('  ' + value[1] + ': ' + value[2]);
      }
      out.push(block);
    }
  }
  return out.map((b) => b.join('\n')).join('\n');
}

export function describeFailure(verify) {
  const failed = verify.results.find((r) => r.exit !== 0);
  if (!failed) return '';
  const failures = failed.failures ? `Failing tests:\n${failed.failures}\n\n` : '';
  return `Verify step "${failed.name}" (${failed.run}) exited ${failed.exit}.\n\n${failures}${failed.tail}`;
}

export async function isAncestor(cwd, ancestor, descendant) {
  const res = await run('git', ['merge-base', '--is-ancestor', ancestor, descendant], { cwd });
  return res.code === 0;
}
