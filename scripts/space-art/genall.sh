#!/usr/bin/env bash
# genall.sh name[:style] ...  : runs the named sheets three at a time at 2K
HERE="$(cd "$(dirname "$0")" && pwd)"
n=0
for spec in "$@"; do
  name="${spec%%:*}"
  style=""
  if [ "$spec" != "$name" ]; then style="${spec#*:}"; fi
  ( bash "$HERE/gen.sh" "$name" 2K "$name.txt" $style > "$HERE/gen/$name.log" 2>&1; echo "finished $name" ) &
  n=$((n + 1))
  if [ $((n % 3)) -eq 0 ]; then wait; fi
done
wait
echo "all done"
