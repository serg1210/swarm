import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('before any setup instructions, offer a browser path and a safe retry', () => {
  const doc = readFileSync(new URL('../../../../docs/TROUBLESHOOTING.md', import.meta.url), 'utf8');
  const lead = doc.split(/^## /m)[0].replace(/\s+/g, ' ');
  assert.ok(lead.includes('https://serg1210.github.io/swarm/#help'));
  assert.match(lead, /Test on my device/i);
  assert.match(lead, /no (?:sign.in|login|account)|without (?:a |an )?(?:sign.in|login|account)|without signing in/i);
  assert.match(lead, /local|stay.*device|stay.*browser|stay.*screen/i);
  assert.match(lead, /GitHub/);
  assert.ok(lead.includes('`swarm first`'));
  assert.ok(doc.trim().split(/\s+/).length <= 900);
});
