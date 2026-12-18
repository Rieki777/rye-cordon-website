# Source this before any HyperFrames call made for the design exploration.
# Reuses the pinned HyperFrames 0.8.160 install and chrome-headless-shell from ../research2/hyperframes
# (read-only), but keeps HOME, TEMP, caches and outputs inside this design folder.
# Telemetry, self-update, runtime npm installs and skill installs are switched off, and Node's fetch is
# pointed at a dead proxy so any remote font/CDN download would fail loudly instead of happening quietly.
export DESIGN_ROOT="/c/Users/taren/AppData/Local/Temp/claude/C--Users-taren-Desktop-rye-cordon-website/f26df495-9061-4782-9e30-c2ba1f777c01/scratchpad/design"
export HF_RESEARCH="$DESIGN_ROOT/../research2/hyperframes"
DESIGN_WIN="$(cygpath -w "$DESIGN_ROOT")"; export DESIGN_WIN
export HOME="$DESIGN_ROOT/sandbox-home"
export USERPROFILE="$DESIGN_WIN\\sandbox-home"
# APPDATA / LOCALAPPDATA are deliberately NOT redirected: doing so made the Windows `python` alias
# auto-install a fresh Python into the sandbox. Scripts call the real interpreter by absolute path.
export PY="C:/Users/taren/AppData/Local/Python/pythoncore-3.14-64/python.exe"
export TEMP="$DESIGN_WIN\\tmp"
export TMP="$TEMP"
export npm_config_cache="$DESIGN_WIN\\tmp\\npm-cache"
export npm_config_update_notifier=false
export npm_config_offline=true
export PUPPETEER_SKIP_DOWNLOAD=1
export PUPPETEER_CACHE_DIR="$DESIGN_WIN\\sandbox-home\\.cache\\puppeteer"
export HYPERFRAMES_NO_TELEMETRY=1
export DO_NOT_TRACK=1
export HYPERFRAMES_NO_UPDATE_CHECK=1
export HYPERFRAMES_SKIP_SKILLS=1
export HYPERFRAMES_NO_AUTO_INSTALL=1
export HYPERFRAMES_EXTRACT_CACHE_DIR="$DESIGN_WIN\\tmp\\extract-cache"
export HYPERFRAMES_FONT_CACHE_DIR="$DESIGN_WIN\\tmp\\font-cache"
export HYPERFRAMES_BROWSER_PATH="$(cygpath -w "$HF_RESEARCH/chs/chrome-headless-shell.exe")"
# Belt and braces: Node >= 24 honours these for fetch() when NODE_USE_ENV_PROXY=1.
export NODE_USE_ENV_PROXY=1
export HTTP_PROXY="http://127.0.0.1:9"
export HTTPS_PROXY="http://127.0.0.1:9"
export NO_PROXY="localhost,127.0.0.1,::1"
export HF_CLI="$HF_RESEARCH/bench/node_modules/hyperframes/bin/hyperframes.mjs"
export HF_CLI_WIN="$(cygpath -w "$HF_CLI")"
mkdir -p "$DESIGN_ROOT/tmp/font-cache" "$DESIGN_ROOT/tmp/extract-cache"
hf() { node "$HF_CLI_WIN" "$@"; }
