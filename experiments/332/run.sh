#!/usr/bin/env bash
# Only run in a disposable environment with no credentials.
set -euo pipefail
cd "$(dirname "$0")"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export HOME="$tmp" SWARM_HOME="$tmp/swarm"
fetch() {
  mkdir "$tmp/$1"
  curl -fsSL "https://codeload.github.com/serg1210/swarm/tar.gz/$2" |
    tar xz --strip-components=1 -C "$tmp/$1"
}
fetch board 32ed2dbe0e3cf0a612b824e69f5ba6013f277b43
fetch fixture a4eb1f6bf48b89e1f050351cbb60db0cf832037e
node --test ../../test/integrated-evidence.test.mjs
node replay.mjs "$tmp/board" "$tmp/fixture/experiments/336/compiler" 10 | tee "$tmp/result.jsonl"
node summary.mjs "$tmp/result.jsonl"
