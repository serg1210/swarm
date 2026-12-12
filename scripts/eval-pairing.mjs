// Run separately from sandboxed tests. Uses loopback only and an inert runner.
import assert from 'node:assert/strict';
import { pairTask } from '../src/connect.mjs';
import { pairedLauncher } from '../site/join-project.mjs';

for (const runner of ['claude', 'codex']) {
  let starts = 0, accepted = 0;
  const choice = { repo: 'example/tools', ref: 'core/start', runner };
  const pair = await pairTask({ ...choice, login: 'volunteer' }, () => { starts++; });
  try {
    const { hash, origin } = new URL(pair.url);
    const [port, token] = hash.slice(6).split('.');
    const endpoint = 'http://127.0.0.1:' + port + '/start';
    const send = (url, options) => fetch(url, { ...options, headers: { ...options.headers, origin } });
    const headers = { origin, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
    const opts = { method: 'POST', headers, body: JSON.stringify(choice) };
    assert.equal((await fetch(endpoint, { method: 'OPTIONS', headers: { origin } })).status, 204);
    for (const overrides of [{ origin: 'https://example.com' }, { Authorization: 'Bearer invalid' }]) {
      assert.equal((await fetch(endpoint, { ...opts, headers: { ...headers, ...overrides } })).status, 403);
    }
    for (const wrong of [{ repo: 'wrong/tools' }, { ref: 'core/other' }, { runner: 'other' }]) {
      assert.equal((await fetch(endpoint, { ...opts, body: JSON.stringify({ ...choice, ...wrong }) })).status, 409);
    }
    const launch = pairedLauncher(hash, send, login => { assert.equal(login, 'volunteer'); accepted++; });
    assert.equal((await launch(choice)).state, 'setup');
    assert.equal(starts, 0);
    const click = () => launch({ ...choice, authorized: true });
    const states = await Promise.all([click(), click()]);
    assert.deepEqual(states.map(s => s.state), ['sent', 'sent']);
    assert.equal((await click()).state, 'fallback');
    assert.equal(starts, 1);
    assert.equal(accepted, 1);
    console.log(runner, 'loopback passed. Two clicks, one callback. Origin, token, repo, ref, runner and replay checks passed.');
  } finally { pair.close(); }
}
const expired = await pairTask({ repo: 'org/app', ref: 'core/a', runner: 'codex', login: 'volunteer' }, () => assert.fail('expired pairing started'), 1);
await new Promise(resolve => setTimeout(resolve, 25));
const launch = pairedLauncher(new URL(expired.url).hash, fetch, () => assert.fail());
assert.equal((await launch({ authorized: true, runner: 'codex', repo: 'org/app', ref: 'core/a' })).state, 'fallback');
console.log('Expired link falls back.');
