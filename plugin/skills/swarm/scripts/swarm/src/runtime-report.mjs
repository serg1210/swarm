import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { newestRelease } from './update.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
function revision(dir) {
  try {
    const {commit} = JSON.parse(fs.readFileSync(path.join(dir, 'release.json'), 'utf8'));
    return /^[a-f0-9]{40}$/.test(commit) ? commit : null;
  } catch { return null; }
}

// Report only what this process can observe. A staged version does not
// establish the active revision or update a marketplace installation.
export function runtimeReport(channel) {
  const staged = newestRelease({current: pkg.version});
  const bundled = fs.existsSync(path.join(root, 'cli', 'swarm.mjs'));
  return {
    channel, installedPlugin: null, latestReviewedRelease: null,
    bundledCli: process.env.SWARM_BUNDLED_VERSION || (bundled && !fs.existsSync(path.join(root,'release.json')) ? pkg.version : null),
    effective: {version: pkg.version, releaseCommit: revision(root)},
    newerStaged: staged ? {version:staged.version, releaseCommit:revision(staged.dir)} : null,
    restartNeededForStaged: !!staged,
    capabilities: ['local-after-selection', 'assertion-retry-budget', 'action-intent'],
    personalHostUpdate: 'unavailable', organizationPublication: 'unavailable',
  };
}
