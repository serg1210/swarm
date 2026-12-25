import test from 'node:test';
import assert from 'node:assert/strict';
import { findSecrets, kindsIn } from '../../../../src/secrets.mjs';

// Invented values, joined from parts so this file never matches a secret scanner itself.
const R = 'A1b2C3d4E5f6G7h8J9k0L1m2N3p4Q5r6S7t8U9v0W1x2Y3z4';
const aws = 'wJalrXUtnFEMI/K7MDENG+bPxRfiCY' + R.slice(0, 10);
const jwt = 'ey' + 'J' + R.slice(0, 20) + '.ey' + 'J' + R + '.' + R.slice(4, 30) + '_-' + R;
const samples = [
  ['a GitHub token', 'gh' + 's_1234567_' + jwt],
  ['an npm token', 'np' + 'm_' + R.slice(0, 36)],
  ['a GitLab token', 'gl' + 'pat-' + R.slice(0, 20)],
  ['a Stripe live key', 'sk_' + 'live_' + R.slice(0, 24)],
  ['a Stripe live key', 'rk_' + 'live_' + R],
  ['a Slack token', 'xa' + 'pp-1-A012ABCD345-1234567890-' + R],
  ['a Hugging Face token', 'h' + 'f_' + R.slice(0, 34)],
  ['a PyPI token', 'py' + 'pi-AgE' + 'IcHlwaS5vcmc' + R + R],
  ['an AWS secret key', '"Secret' + 'AccessKey": "' + aws + '"'],
  ['an AWS secret key', '"aws_secret_' + 'access_key": "' + aws + '"'],
  ['an AWS secret key', "secret" + "AccessKey: '" + aws + "'"],
];
const patch = (line) => `diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -0,0 +1 @@\n+${line}\n`;

test('current credential formats are found, alone and in an added line', () => {
  for (const [kind, value] of samples) {
    const name = kind + ' ' + value.slice(0, 9);
    assert.deepEqual(kindsIn(value), [kind], name);
    assert.deepEqual(findSecrets(patch('token = ' + value + ' ')), [{ file: 'x', kind }], name);
  }
});

test('filler, test keys and ordinary code are not reported', () => {
  for (const line of [
    'np' + 'm_' + 'x'.repeat(36), 'gl' + 'pat-' + 'x'.repeat(20), 'sk_' + 'live_' + 'X'.repeat(24), 'h' + 'f_' + '0'.repeat(34),
    'sk_' + 'test_' + R, 'process.env.npm_config_registry || npm_package_json_and_other_lifecycle_names',
    'const hf_model_repository_name_or_path = load_hf_dataset();', 'ghs_ tokens, npm_ tokens and glpat- tokens are refused',
    'const { AccessKeyId, SecretAccessKey } = await credentials();', 'secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,',
    '"SecretAccessKey": "<your secret access key from the console>"', 'https://pypi.org/project/swarm', 'xapp-icon-large-button',
  ]) assert.deepEqual(kindsIn(line), [], line.slice(0, 24));
});

test('formats matched before keep their kind', () => {
  assert.deepEqual(kindsIn('gh' + 'p_' + R.slice(0, 36)), ['a GitHub token']);
  assert.deepEqual(kindsIn('gh' + 's_' + R.slice(0, 36)), ['a GitHub token']);
  assert.deepEqual(kindsIn('xo' + 'xb-1234567890-' + R), ['a Slack token']);
  assert.deepEqual(kindsIn('AWS_SECRET_' + 'ACCESS_KEY=' + aws), ['an AWS secret key']);
  assert.deepEqual(kindsIn('sk-' + 'ant-api03-' + R), ['an Anthropic API key']);
  assert.deepEqual(kindsIn('sk-' + 'proj-' + R), ['an OpenAI API key']);
});
