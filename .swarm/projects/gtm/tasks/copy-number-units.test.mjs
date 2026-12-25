import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkAsset, checkClaims, loadContext } from '../../../../gtm/checks/lib.mjs';

const root = fileURLToPath(new URL('../../../../gtm/', import.meta.url));
const live = loadContext(root);
// Fixed facts, so a maintainer's later edit to facts.json cannot change what this test means.
const ctx = {
  ...live,
  facts: {
    ...live.facts,
    facts: [{ id: 'reserve', claim: 'By default Swarm leaves 20% of the weekly and 5-hour windows untouched. It needs Node 20 or newer.' }],
    numbers: ['20%', '$3', '2 attempts', '90 minutes'],
  },
};
const claims = (body) => checkClaims({ file: path.join(root, 'assets', 'example.md'), meta: {}, body }, ctx);
const rejects = (body, figure) => assert.ok(
  claims(body).some((p) => /not backed/.test(p) && p.includes(figure)),
  `accepted an unbacked figure: "${body}" -> ${JSON.stringify(claims(body))}`,
);

test('a figure is reported whatever it counts', () => {
  for (const unit of ['engineers', 'contributors', 'maintainers', 'workers', 'companies', 'teams', 'customers',
    'pull requests', 'PRs', 'commits', 'reviews', 'tokens', 'downloads', 'agents', 'seconds', 'months', 'years']) {
    rejects(`So far it is 4,000 ${unit} in all.`, '4,000');
  }
  rejects('Merged 340 pull requests from 58 workers.', '340');
  rejects('Merged 340 pull requests from 58 workers.', '58');
  rejects('It adds 1 maintainer and 1 company.', '1 maintainer');
});

test('hyphenated figures are reported', () => {
  rejects('A 20-minute setup.', '20');
  rejects('Watch the 90-second demo.', '90');
  rejects('Built by a 12-engineer group.', '12');
});

test('multiples, percentages, scale words and other currencies are reported', () => {
  rejects('It is 10 times faster.', '10');
  rejects('It is 10× faster.', '10');
  rejects('It uses 50 percent less.', '50');
  rejects('It saved 5 million of them.', '5');
  rejects('It costs €40 to run.', '40');
  rejects('It costs £40 to run.', '40');
  rejects('Volunteers donated $3 million.', '$3');
});

test('figures that were reported before still are', () => {
  rejects('Trusted by 4,000 developers.', '4,000 developers');
  rejects('Save $500 a week.', '$500');
  rejects('It is 10x faster.', '10x');
  rejects('It is 35% cheaper.', '35%');
  rejects('It took 3 attempts.', '3 attempts');
});

test('backed figures pass in every spelling', () => {
  for (const body of [
    'It leaves 20% of the weekly and 5-hour windows untouched and caps a run at $3 API-equivalent.',
    'It leaves 20 percent alone.',
    'A claim has a 90-minute life.',
    'It makes 2 attempts, and a claim lapses after 90 minutes.',
    'The 5 hour window is read first.',
  ]) assert.deepEqual(claims(body), [], body);
});

test('a number backed for one unit does not back another', () => {
  rejects('It has 20 engineers.', '20');
  rejects('Setup takes 5 months.', '5');
});

test('list numbers, sentence ends, versions and names are not figures', () => {
  for (const body of [
    '1. Volunteers choose a project.\n2. Agents edit a clone.\n3. Reviews are signed.',
    '1) Workers sign a receipt.',
    'It needs Node 20. Workers sign a receipt.',
    'Ubuntu 24.04 and newer; ed25519-signed; MITNC-1.1.',
  ]) assert.deepEqual(claims(body), [], body);
});

test('the forbidden-phrase rule is unchanged and shipped assets still pass', () => {
  assert.ok(claims('We pool your tokens.').some((p) => p.includes('pool')));
  assert.deepEqual(claims('This is not a peer-to-peer network.'), []);
  const dir = path.join(root, 'assets');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.md'))) {
    const res = checkAsset(path.join(dir, f), live);
    assert.ok(res.ok, `${f}: ${JSON.stringify(res.results)}`);
  }
});
