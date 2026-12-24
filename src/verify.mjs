// Verification of a contribution: a policy check on the diff, then the project's verify
// commands inside the sandbox. The same code runs on the volunteer's machine before
// submitting, on a reviewer's machine, and in CI. Nobody's word is taken for it.
import { must, run, sha256, tail, matchesAny } from './util.mjs';
import { protectedGlobs, verifySteps } from './project.mjs';
import { runSandboxed } from './sandbox.mjs';
import { isManifest, dependencyChanges, checkPractices } from './practices.mjs';

export const git = (cwd, args, opts = {}) =>
  // No hooks, and no replace refs: a submission's own code could add one to swap what Swarm reads.
  must('git', ['--no-replace-objects', '-c', 'core.hooksPath=/dev/null', '-c', 'core.quotepath=off', ...args], { cwd, ...opts });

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

// Failing tests are read from TAP. Node 23 and later print another format unless asked, so ask
// wherever a step starts a `node --test` run. A step that names a reporter anywhere is left alone.
// shortcut: a run behind `npm test` or another wrapper keeps Node's default.
export const asTap = run => /--test-reporter/.test(run) ? run
  : run.replace(/(^|&&|\|\||;|\n)(\s*)node --test(?=\s|$)/g, '$1$2node --test --test-reporter=tap');
// Node refuses to start with two reporters and no destinations.
const REPORTER_CLASH = /ERR_INVALID_ARG_VALUE\]: The argument '--test-reporter'/;

/** Run every verify step. Stops at the first failure. */
export async function runVerify(project, task, { workDir, sandbox, onStep }) {
  const results = [];
  for (const s of verifySteps(project, task)) {
    const started = Date.now();
    if (onStep) onStep(s);
    const opts = { workDir, mode: sandbox, project, timeoutMs: (s.timeoutSec || 300) * 1000 };
    let res = await runSandboxed(asTap(s.run), opts);
    // A reporter this code cannot see (a shell variable, an image's NODE_OPTIONS) clashes with the
    // added one, and Node stops before running a test. Only then does the declared command decide:
    // a run that printed anything or ran out of time gets no second try, whatever its stderr says.
    const refused = res.code !== 0 && !res.timedOut && !res.stdout.trim() && REPORTER_CLASH.test(res.stderr);
    if (refused && asTap(s.run) !== s.run) res = await runSandboxed(s.run, opts);
    const output = `${res.stdout}\n${res.stderr}`;
    results.push({
      name: s.name,
      run: s.run,
      exit: res.timedOut ? 124 : res.code,
      ms: Date.now() - started,
      outputSha256: sha256(output),
      tail: tail(output, 60),
      failures: tapFailures(output),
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
