---
title: Recognize more credential formats before publishing
outcome: A change that contains a current GitHub, npm, GitLab, Stripe, Slack app, Hugging Face, PyPI or AWS credential is refused
feature: Security
size: S
paths: ["src/secrets.mjs","test/secret-scan-token-formats.test.mjs"]
verify: ["node --test .swarm/projects/core/tasks/secret-scan-token-formats.test.mjs"]
---
## Goal

`kindsIn` and `findSecrets` in src/secrets.mjs are the last check before a change is pushed. They return nothing for several credential formats that sit in ordinary configuration files and environments. Add patterns for these:

- GitHub App installation tokens in the current format, which GitHub Actions and cloud sessions use: `ghs_`, digits, `_`, then a JWT (three parts of letters, digits, `-` and `_`, joined by dots). Report `a GitHub token`.
- npm tokens (`npm_` and 36 letters or digits): `an npm token`.
- GitLab personal access tokens (`glpat-` and at least 20 letters, digits, `-` or `_`): `a GitLab token`.
- Stripe live keys (`sk_live_` or `rk_live_` and at least 24 letters or digits): `a Stripe live key`. Test keys (`sk_test_`) are not reported.
- Slack app tokens (`xapp-`, a digit, `-`, then at least 10 letters, digits or `-`): `a Slack token`.
- Hugging Face tokens (`hf_` and at least 34 letters or digits): `a Hugging Face token`.
- PyPI tokens (`pypi-AgE` and at least 50 letters, digits, `-` or `_`): `a PyPI token`.
- An AWS secret key written as JSON, `"aws_secret_access_key": "..."` or `"SecretAccessKey": "..."` (the form the AWS CLI stores and prints), or in JavaScript, `secretAccessKey: '...'`. Today only `aws_secret_access_key = ...` matches, because the quote before the colon breaks the pattern. Report `an AWS secret key`.

Keep the patterns precise: filler such as `npm_xxxx...` and ordinary identifiers must stay unreported. Everything matched today keeps its kind, `kindsIn` names a kind only once for one value, and results still never contain the matched text. Build sample tokens in tests by joining strings, as test/secret-scan.test.mjs does, so that no file contains one.

## Acceptance

- Pass the pinned secret-scan-token-formats check and the existing test suite offline.
- Add regression coverage in test/secret-scan-token-formats.test.mjs without changing verification rules.
