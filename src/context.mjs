// Optional CLI-worker context. The operator supplies a trusted external tool.
// Repomix never sees the checkout, its Git metadata or its executable configuration.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { git } from './verify.mjs';
import { matchesAny, run, warn } from './util.mjs';
import { protectedGlobs } from './project.mjs';

const maxInput = 128 * 1024;
const maxOutput = 8192;

async function stageSources({ dir, base, project, task }, out) {
  if (!/^[0-9a-f]{40}$/.test(base)) return false;
  const tree = await git(dir, ['ls-tree', '-rlz', base], { timeoutMs: 5000 });
  if (!tree.endsWith('\0')) return false;
  const protect = protectedGlobs(project);
  let reads = 0, bytes = 0, staged = false;
  for (const entry of tree.split('\0')) {
    const match = /^100(?:644|755) blob ([0-9a-f]{40}) +(\d+)\t((?:[\w-][\w.-]*\/)*[\w-][\w.-]*\.[cm]?[jt]sx?)$/.exec(entry);
    if (!match) continue;
    const [, oid, length, file] = match;
    const size = Number(length);
    if (/(^|[/.])config[./]|(^|\/)node_modules\//i.test(file) || !size || bytes + size > maxInput) continue;
    if (!matchesAny(file, project.paths) || !matchesAny(file, task.paths) || matchesAny(file, protect)) continue;
    if (++reads > 12) break;
    bytes += size;
    const data = await git(dir, ['cat-file', 'blob', oid], { maxBuffer: maxInput, timeoutMs: 2000 });
    if (data.includes('\0') || data.includes('\uFFFD') || Buffer.byteLength(data) !== size) continue;
    const dest = path.join(out, file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, data, { flag: 'wx' });
    staged = true;
  }
  return staged;
}

export async function taskContext(scope, cli = process.env.SWARM_REPOMIX_CLI, timeoutMs = 15000) {
  if (!cli || !['M', 'L'].includes(scope.task.size)) return '';
  let home;
  try {
    if (!path.isAbsolute(cli)) return '';
    const tool = fs.realpathSync(cli);
    if (!tool.endsWith('/bin/repomix.cjs') || !fs.statSync(tool).isFile() ||
        tool.startsWith(fs.realpathSync(scope.dir) + path.sep)) return '';
    const meta = path.resolve(path.dirname(tool), '../package.json');
    if (!fs.lstatSync(meta).isFile()) return '';
    const pkg = JSON.parse(fs.readFileSync(meta, 'utf8'));
    if (pkg.name !== 'repomix' || pkg.version !== '1.19.0') return '';

    home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-context-'));
    const cwd = path.join(home, 'sources');
    if (!await stageSources(scope, cwd)) return '';
    const result = await run(process.execPath, [tool, '--compress', '--style', 'plain', '--stdout', '--quiet',
      '--no-git-sort-by-changes', '--no-file-summary', '--no-directory-structure'], {
      cwd, timeoutMs, maxBuffer: maxOutput, env: { HOME: home, TMPDIR: home, NODE_DISABLE_COMPILE_CACHE: '1', PATH: '/usr/bin:/bin' },
    });
    if (result.code || result.timedOut || result.stdout.length >= maxOutput || !result.stdout.trim()) return '';
    const quoted = JSON.stringify(result.stdout.trim()).replace(/[\u0085\u2028\u2029]/g, ' ');
    return Buffer.byteLength(quoted) <= maxOutput ? quoted : '';
  } catch {
    return ''; // Missing tools, unreadable sources and failed compression leave the prompt unchanged.
  } finally {
    if (home) {
      try {
        fs.rmSync(home, { recursive: true, force: true, maxRetries: 2 });
      } catch {
        warn(`Could not remove temporary Repomix directory ${path.basename(home)}. Remove it from your temp folder.`);
      }
    }
  }
}
