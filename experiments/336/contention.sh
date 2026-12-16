#!/usr/bin/env bash
# Run only on a disposable Linux host with pinned bd on PATH, bash, jq and GNU date.
set -euo pipefail
root_dir=$(mktemp -d)
trap 'rm -rf "$root_dir"' EXIT
export BEADS_NO_DAEMON=1 HOME="$root_dir"
cd "$root_dir"
git init -q
bd version
du -h "$(command -v bd)"
bd init --prefix lab --quiet
create() { bd create "$1" -p "$2" --json | jq -er .id; }
root=$(create '1461940868:329 [P0] Protocol conformance revoked claim can still publish a submission' 0)
cosmetic=$(create 'fixture:cosmetic' 3)
child=$(create 'fixture:child' 1)
leaf=$(create 'fixture:leaf' 1)
bd dep add "$child" "$root"
bd dep add "$leaf" "$child"
time bd ready --json | jq -e --arg a "$root" --arg b "$cosmetic" 'map(.id) | debug == [$a,$b]'
bd blocked --json | jq -e 'length == 2'
bd close "$root"
bd ready --json | jq -e --arg a "$child" 'map(.id) | debug | index($a) != null'
bd close "$child"
bd ready --json | jq -e --arg a "$leaf" 'map(.id) | debug | index($a) != null'
for i in $(seq 1 10); do
  id=$(create "race-$i" 2)
  start=$(date +%s%N)
  bd update "$id" --claim --actor first >first.log 2>&1 & p=$!
  bd update "$id" --claim --actor second >second.log 2>&1 & q=$!
  exits=0
  if wait "$p"; then exits=$((exits+1)); fi
  if wait "$q"; then exits=$((exits+1)); fi
  owner=$(bd show "$id" --json | jq -er '.[0] | select(.status=="in_progress") | .assignee')
  wins=0
  for actor in first second; do
    if [ "$actor" = "$owner" ]; then wins=$((wins+1)); fi
  done
  bd ready --limit 0 --json | jq -e --arg id "$id" 'map(.id) | index($id) == null'
  echo "race $i zero_exits=$exits observed_owner=$owner matches=$wins ns=$(( $(date +%s%N) - start ))"
  test "$wins" = 1
done
