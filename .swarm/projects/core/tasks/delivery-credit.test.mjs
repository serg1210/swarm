import test from 'node:test';
import assert from 'node:assert/strict';
import { deliveryCredits } from '../../../../src/delivery-credit.mjs';

const receipt = { kind:'receipt', valid:true, project:'core', task:'a', signer:{id:'me', handle:'same'} };
const release = { id:'v1', benefit:'Copy a checklist', tasks:[{ref:'core/a'},{ref:'core/b'}],
  delivery:{phase:'available', url:'https://example.org/v1', availableAt:'2027-01-04T10:00:00Z'} };
const get = patch => deliveryCredits({ repo:'team/project', project:'core', me:'me', releases:[release],
  receipts:[receipt,receipt,{...receipt,task:'b'},{...receipt,task:'other'}], seen:[], ...patch });

test('one durable receipt links a contributor back to the build', () => {
  const rows = get({});
  assert.equal(rows.length, 1);
  const [entry] = rows;
  assert.deepEqual(entry.refs, ['core/a','core/b']);
  assert.equal(entry.url, release.delivery.url);
  assert.equal(entry.unread, true);
  assert.ok(entry.key);
  assert.equal(get({seen:[entry.key]})[0].unread, false);
  assert.notEqual(get({repo:'team/other'})[0].key, entry.key);
});

test('merge alone, invalid signatures, namesakes and unrelated work give no notice', () => {
  assert.deepEqual(get({releases:[{...release,delivery:{phase:'verifying'}}]}), []);
  for (const patch of [{project:'gtm'},{task:'other'},{valid:false},{signer:{id:'peer',handle:'same'}}]) {
    assert.deepEqual(get({receipts:[{...receipt,...patch}]}), []);
  }
});
