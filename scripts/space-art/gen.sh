#!/usr/bin/env bash
# gen.sh <name> <1K|2K> <prompt-file> [style-file]: one generated sheet into gen/<name>.png.
# Needs GEMINI_API_KEY in the environment and the nano-banana-pro skill's generate_image.py
# (set NANO_BANANA to its path). The key is never printed.
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
: "${GEMINI_API_KEY:?Set GEMINI_API_KEY first}"
: "${NANO_BANANA:?Set NANO_BANANA to the path of generate_image.py}"
mkdir -p "$HERE/gen"
cd "$HERE/gen"
STYLE="$(cat "$HERE/prompts/${4:-_style.txt}")"
PROMPT="$(cat "$HERE/prompts/$3") $STYLE"
uv run "$NANO_BANANA" --prompt "$PROMPT" --filename "$1.png" --resolution "$2" 2>&1 | grep -v -i "key" | tail -3
