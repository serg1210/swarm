// Optional live smoke check using the scanner and reporter image used by the PR workflow.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'swarm-osv-'));
const image = 'ghcr.io/google/osv-scanner-action:v2.7.1';
const run = (args, status, reporter = false) => {
  const result = spawnSync('docker', ['run', '--rm', '-v', dir + ':/work', '-w', '/work',
    ...(reporter ? ['--entrypoint', '/root/osv-reporter'] : []), image, args.join('\n')],
    { encoding: 'utf8', timeout: 180000 });
  if (result.error) throw result.error;
  assert.equal(result.status, status, result.stderr + result.stdout);
};
const scan = (name, status) => {
  run(['--format=json', '--output=' + name, '--allow-no-lockfiles', '-r', './'], status);
  return JSON.parse(readFileSync(join(dir, name), 'utf8')).results;
};
try {
  assert.deepEqual(scan('empty.json', 0), []);
  // Metadata only. Nothing is installed, downloaded from npm, or executed from the fixture.
  writeFileSync(join(dir, 'package-lock.json'), JSON.stringify({
    name: 'fixture', version: '1.0.0', lockfileVersion: 3,
    packages: { '': { dependencies: { lodash: '4.17.15' } }, 'node_modules/lodash': { version: '4.17.15' } },
  }));
  const results = scan('finding.json', 1);
  assert.ok(results.some(r => r.packages.some(p => p.package.name === 'lodash' && p.vulnerabilities?.length)));
  const compare = (old, code) => run(['--old=' + old, '--new=finding.json', '--fail-on-vuln=true',
    '--output=results.sarif'], code, true);
  compare('empty.json', 1);
  compare('finding.json', 0);
  console.log('OSV accepted the empty base, rejected a new finding and accepted an unchanged finding.');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
