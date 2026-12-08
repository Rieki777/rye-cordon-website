#!/usr/bin/env bash
# Render one built project's overlay layer as an RGBA PNG sequence (the cheapest alpha path measured in
# research2/hyperframes), CPU-only Chrome, 1 worker, strict variables. Logs + wall time go to work/logs/.
# usage: bash render_overlay.sh <project-name under work/> [extra render flags]
set -euo pipefail
source "$(dirname "$0")/env.sh"
P="$1"; shift
mkdir -p "$DESIGN_ROOT/work/logs"
cd "$DESIGN_ROOT/work"
LOG="$DESIGN_ROOT/work/logs/$P.log"
OUT="$DESIGN_ROOT/work/overlay_$P"
rm -rf "$OUT"
hf lint "$P" > "$DESIGN_ROOT/work/logs/$P.lint.log" 2>&1 || true
T0=$(date +%s.%N)
hf render "$P" --format png-sequence --output "$(cygpath -w "$OUT")" \
   --variables-file "$(cygpath -w "$DESIGN_ROOT/work/$P/vars.json")" --strict-variables \
   --no-browser-gpu --workers 1 "$@" > "$LOG" 2>&1
T1=$(date +%s.%N)
echo "wall_s=$(awk "BEGIN{printf \"%.1f\", $T1-$T0}")  $(sed 's/\x1b\[[0-9;]*m//g' "$LOG" | grep -a -o 'rendered in [0-9.]*s' | tail -1)  frames=$(ls "$OUT" | wc -l)" | tee "$DESIGN_ROOT/work/logs/$P.time"
sed 's/\x1b\[[0-9;]*m//g' "$DESIGN_ROOT/work/logs/$P.lint.log" | grep -E "error|warning|✗|⚠" | head -10 || true
sed 's/\x1b\[[0-9;]*m//g' "$LOG" | grep -a -i -E "variable issue|warn|error|cdn|google|deterministic|fetch" | grep -v "^@hf" | head -10 || true
