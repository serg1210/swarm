#!/usr/bin/env node
// The launcher. It runs the newest Swarm release staged on this machine when that is newer than
// this copy (see src/update.mjs), so an installed plugin keeps itself up to date; otherwise it runs
// this copy. Everything it starts (connector jobs, child commands) goes through the same choice.
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let entry = path.join(root, 'src', 'cli.mjs');
try {
  const { pickEntry } = await import(pathToFileURL(path.join(root, 'src', 'update.mjs')));
  const pick = pickEntry({ root });
  if (pick.launcher) {
    entry = pick.entry;
    process.env.SWARM_RUNNING_RELEASE = pick.version;
    process.env.SWARM_BUNDLED_VERSION = pick.bundled;
    process.env.SWARM_RELEASE_DIR = path.dirname(path.dirname(pick.launcher));
    process.argv[1] = pick.launcher;
  }
} catch {
  // An update that cannot be read never stops Swarm: this copy runs.
}

const { main } = await import(pathToFileURL(entry));
main(process.argv.slice(2)).catch((err) => {
  process.stderr.write(`${process.stderr.isTTY && !process.env.NO_COLOR ? '\x1b[31m✗\x1b[0m' : '✗'} ${err.message}\n`);
  if (process.env.SWARM_DEBUG) process.stderr.write(`${err.stack}\n`);
  process.exitCode = 1;
});
