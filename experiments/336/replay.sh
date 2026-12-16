#!/usr/bin/env bash
# From a trusted checkout at this PR. Requires git, curl, bash, jq and Node 22.
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export HOME="$tmp" SWARM_HOME="$tmp/swarm-home"
unset SPECIFY_FEATURE SPECIFY_FEATURE_DIRECTORY GIT_DIR GIT_WORK_TREE
fetch() {
  mkdir "$tmp/$1"
  curl -fsSL "https://codeload.github.com/$2/tar.gz/$3" | tar xz --strip-components=1 -C "$tmp/$1"
}
fetch native serg1210/swarm 609e8d3c2b3d0b118b05835772b081be91ac5cec
fetch fenced serg1210/swarm 32ed2dbe0e3cf0a612b824e69f5ba6013f277b43
fetch before serg1210/swarm b997bf7cff4f37ecf85cdce0881099db985d477f
fetch after serg1210/swarm 67db9d89eb0c2cd41f8058765d09a594c48f0031
fetch kit github/spec-kit a5f53678faceb3264f7c5ebeb62ef6221eefb652
lab=experiments/336
node --test test/planning-inventory.test.mjs "$lab"/backlog.test.mjs "$lab"/compiler/test/*.mjs
node "$lab/compare.mjs" "$tmp/before" "$tmp/after"
node "$lab/plan.mjs" "$tmp/kit" "$tmp/after"
node "$lab/race.mjs" "$tmp/native" "$tmp/fenced"
if [[ ${UPSTREAM:-} == beads ]]; then
  fetch bd gastownhall/beads c064f2aa99814d65a439b7b700fa02c44c4e0bb2
  (cd "$tmp/bd" && go build -mod=readonly -o "$tmp/bin-bd" ./cmd/bd)
  mkdir "$tmp/bin"
  mv "$tmp/bin-bd" "$tmp/bin/bd"
  PATH="$tmp/bin:$PATH" SWARM_LAB_BD=1 node --test "$lab/backlog.test.mjs"
  PATH="$tmp/bin:$PATH" bash "$lab/contention.sh"
elif [[ ${UPSTREAM:-} == symphony ]]; then
  fetch symphony openai/symphony be10a1b79df723d6d7612b5651c8522704dafb2e
  cd "$tmp/symphony/elixir"
  export MIX_ENV=test
  mix local.hex --force
  mix local.rebar --force
  mix deps.get --check-locked
  mix test --trace --seed 336
fi
