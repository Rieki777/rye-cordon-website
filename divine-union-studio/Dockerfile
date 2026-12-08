# M1 1.5: the chrome-headless-shell version, used by its download stage and the runtime's check.
ARG CHS_VERSION=152.0.7977.30

# Stage 1: build whisper.cpp, the transcription fallback. GGML_NATIVE=OFF builds for
# any x86-64 CPU, not just the build machine's, so a move to another host can't crash it.
FROM debian:bookworm-slim AS whisper
RUN apt-get update \
 && apt-get install -y --no-install-recommends build-essential cmake git ca-certificates curl \
 && rm -rf /var/lib/apt/lists/*
RUN git clone --depth 1 --branch v1.7.6 https://github.com/ggml-org/whisper.cpp /whisper \
 && cmake -S /whisper -B /whisper/build -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DGGML_NATIVE=OFF -DGGML_OPENMP=OFF -DWHISPER_BUILD_TESTS=OFF \
   && cmake --build /whisper/build --config Release -j2 --target whisper-cli \
   && mkdir -p /models \
     && sh /whisper/models/download-ggml-model.sh base.en /models

# Stage 2: Telegram's own Bot API server, for big-file mode (files up to 2 GB
# instead of 20 MB). Built from Telegram's source at a pinned commit (Bot API
# 10.3). The first build takes about 25 minutes on 4 cores; later deploys reuse
# the cached layer. At most 4 compile jobs: the largest file alone needs 2.6 GB.
FROM debian:bookworm-slim AS botapi
RUN apt-get update \
 && apt-get install -y --no-install-recommends build-essential cmake git gperf zlib1g-dev libssl-dev ca-certificates \
 && rm -rf /var/lib/apt/lists/*
RUN git clone https://github.com/tdlib/telegram-bot-api /botapi \
 && git -C /botapi checkout e3e9dd8e5b3d7ab8537cd5a10dc31d5ffa8f82d1 \
 && git -C /botapi submodule update --init --recursive --depth 1 \
 && cmake -S /botapi -B /botapi/build -DCMAKE_BUILD_TYPE=Release \
 && cmake --build /botapi/build --target telegram-bot-api -j"$(( $(nproc) < 4 ? $(nproc) : 4 ))" \
 && strip /botapi/build/telegram-bot-api

# M1 1.1: drop. The Studio's web pages (the drop page; the review room later):
# Vite builds web/dist with the dev dependencies, and only web/dist goes on.
FROM node:22-trixie-slim AS web
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /build
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY web ./web
# The pages share a few constants with the server (shared/kill-prompt.ts); Vite
# bundles only what they import. tests/unit/web-imports.test.ts keeps this true.
COPY shared ./shared
RUN pnpm web:build

# Stage 2b (M1 1.3): the Enhance station's pinned downloads, each checked
# against its SHA-256 (computed from the official files on 2026-11-17; spikes
# S4 and S5 in docs/plans/wp-1.3-enhance.md). A mismatch fails the build.
# - deep-filter 0.5.6 (DeepFilterNet3's CLI, MIT/Apache-2.0), tier A's
#   denoiser: the release's static Linux x86-64 musl build. Its --help must
#   list the cap flag the code uses (-a, --atten-lim-db).
# - YuNet 2023mar (MIT, opencv_zoo), the face model analyze runs through
#   onnxruntime-node (pinned with its integrity in pnpm-lock.yaml).
FROM debian:bookworm-slim AS mediamodels
ARG DEEP_FILTER_VERSION=0.5.6
ARG DEEP_FILTER_SHA256=70775e251eee44c0f2451a1e833326cf8bcbbe304d3e7cd12851e6fce72ef7da
ARG YUNET_SHA256=8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl \
 && rm -rf /var/lib/apt/lists/*
RUN mkdir -p /out/deepfilter /out/models \
 && curl -fsSL -o /out/deepfilter/deep-filter "https://github.com/Rikorose/DeepFilterNet/releases/download/v${DEEP_FILTER_VERSION}/deep-filter-${DEEP_FILTER_VERSION}-x86_64-unknown-linux-musl" \
 && echo "${DEEP_FILTER_SHA256}  /out/deepfilter/deep-filter" | sha256sum -c - \
 && chmod +x /out/deepfilter/deep-filter \
 && /out/deepfilter/deep-filter --help > /out/deepfilter/help.txt \
 && grep -q -- "--atten-lim-db" /out/deepfilter/help.txt \
 && curl -fsSL -o /out/models/face_detection_yunet_2023mar.onnx "https://github.com/opencv/opencv_zoo/raw/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx" \
 && echo "${YUNET_SHA256}  /out/models/face_detection_yunet_2023mar.onnx" | sha256sum -c -

# Stage 2c (M1 1.5): chrome-headless-shell for HyperFrames, the graphics layer
# (spike S1, docs/plans/wp-1.5-spike-s1.md): Chrome for Testing's build, pinned
# by version and checksum. CHS_SHA256 was computed from the zip on 2026-11-19,
# and that zip matched CHS_MD5, Google's own stored MD5 of the object (its
# x-goog-hash, for 152.0.7977.30 linux64, 119,388,396 bytes). Both are checked;
# a mismatch, or neither set, fails the build. A new CHS_VERSION needs both anew.
FROM debian:bookworm-slim AS chromeshell
ARG CHS_VERSION
ARG CHS_MD5=5e903740bd679cc55fa93a56d07ccd0c
ARG CHS_SHA256=1b150320178ecabe39726bcf3198ebb896ba2b7a07d870db1710914c42d55221
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl unzip \
 && rm -rf /var/lib/apt/lists/*
RUN if [ -z "${CHS_MD5}" ] && [ -z "${CHS_SHA256}" ]; then echo "chrome-headless-shell has no checksum pinned (CHS_MD5 or CHS_SHA256)" >&2; exit 1; fi \
 && curl -fsSL -o /tmp/chs.zip "https://storage.googleapis.com/chrome-for-testing-public/${CHS_VERSION}/linux64/chrome-headless-shell-linux64.zip" \
 && echo "chrome-headless-shell ${CHS_VERSION} zip sha256: $(sha256sum /tmp/chs.zip | cut -d' ' -f1)" \
 && if [ -n "${CHS_MD5}" ]; then echo "${CHS_MD5}  /tmp/chs.zip" | md5sum -c -; fi \
 && if [ -n "${CHS_SHA256}" ]; then echo "${CHS_SHA256}  /tmp/chs.zip" | sha256sum -c -; fi \
 && unzip -q /tmp/chs.zip -d /opt \
 && mv /opt/chrome-headless-shell-linux64 /opt/chrome-headless-shell \
 && rm /tmp/chs.zip

# Stage 3: what the service runs on. Debian trixie, for its ffmpeg 7.1 (the
# renderer stays valid on bookworm's 5.1 too). The two binaries above are built
# on bookworm and run on trixie's newer glibc and OpenSSL 3 (libssl3t64); the
# ldd step fails the build if either one needs a library this image lacks.
# C1: mariadb-client is Debian's MySQL client (mariadb-dump), for the nightly
# backup (shared/db-backup.ts). Debian ships no Oracle MySQL client; mariadb-dump
# reads MySQL 8 and 9 servers (tests/unit/db-backup.test.ts dumps MySQL 9.7 with it).
FROM node:22-trixie-slim AS runtime
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg fonts-inter ca-certificates libssl3t64 zlib1g tini mariadb-client \
 && rm -rf /var/lib/apt/lists/* \
 && mariadb-dump --version
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 NODE_ENV=production \
    WHISPER_BIN=/usr/local/bin/whisper-cli WHISPER_MODEL=/models/ggml-base.en.bin
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile --prod
COPY --from=whisper /whisper/build/bin/whisper-cli /usr/local/bin/whisper-cli
COPY --from=whisper /models/ggml-base.en.bin /models/ggml-base.en.bin
COPY --from=botapi /botapi/build/telegram-bot-api /usr/local/bin/telegram-bot-api
COPY --from=mediamodels /out/deepfilter/ /opt/deepfilter/
COPY --from=mediamodels /out/models/ /opt/models/
RUN ln -s /opt/deepfilter/deep-filter /usr/local/bin/deep-filter
# M1 1.5: render. HyperFrames is an exact dependency in package.json (0.8.160);
# its browser is the pinned chrome-headless-shell above, with every library
# chrome-headless-shell's own dependency list names, installed outright rather
# than left to whatever ffmpeg happens to pull in (S1 found seven missing), and
# ldd checks none is missing. The CLI runs with telemetry, update checks,
# skills and runtime installs off, and an explicit worker count (auto reads the
# host, not the container's CPU limit); HYPERFRAMES_WORKERS is unset here so
# the app picks it by role (1 in the single service, 2 on a render service).
ARG CHS_VERSION
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      libasound2t64 libatk-bridge2.0-0t64 libatk1.0-0t64 libatspi2.0-0t64 libc6 libcairo2 libcups2t64 \
      libdbus-1-3 libdrm2 libexpat1 libgbm1 libglib2.0-0t64 libnspr4 libnss3 libpango-1.0-0 \
      libx11-6 libxcb1 libxcomposite1 libxdamage1 libxext6 libxfixes3 libxkbcommon0 libxrandr2 \
 && rm -rf /var/lib/apt/lists/*
COPY --from=chromeshell /opt/chrome-headless-shell/ /opt/chrome-headless-shell/
ENV HYPERFRAMES_BROWSER_PATH=/opt/chrome-headless-shell/chrome-headless-shell \
    HYPERFRAMES_NO_TELEMETRY=1 DO_NOT_TRACK=1 HYPERFRAMES_NO_UPDATE_CHECK=1 \
    HYPERFRAMES_SKIP_SKILLS=1 HYPERFRAMES_NO_AUTO_INSTALL=1
RUN ldd "$HYPERFRAMES_BROWSER_PATH" \
 && if ldd "$HYPERFRAMES_BROWSER_PATH" | grep -q "not found"; then echo "chrome-headless-shell needs a library this image lacks" >&2; exit 1; fi \
 && "$HYPERFRAMES_BROWSER_PATH" --version | grep -qF "${CHS_VERSION}" \
 && test -f node_modules/hyperframes/bin/hyperframes.mjs
RUN for bin in /usr/local/bin/telegram-bot-api /usr/local/bin/whisper-cli; do \
      ldd "$bin"; \
      if ldd "$bin" | grep -q "not found"; then echo "$bin needs a library this image lacks" >&2; exit 1; fi; \
    done
COPY . .
# M1 1.1: drop. The built page, served by the api role.
COPY --from=web /build/web/dist ./web/dist

# Stage 4: the renderer's integration tests, on this image's own ffmpeg (and,
# M1 1.5, a real HyperFrames overlay render and composite: graphics.test.ts),
# with the dev dependencies they need. DU_REQUIRE_MEDIA_TOOLS turns a missing tool
# into a failure instead of a skip. A renderer that fails here fails the
# build, and the running deployment stays up.
FROM runtime AS verify
RUN NODE_ENV=development pnpm install --frozen-lockfile \
 && DU_REQUIRE_MEDIA_TOOLS=1 pnpm test:integration \
 && mkdir -p /tmp/verified \
 && ffmpeg -hide_banner -version | head -n 1 > /tmp/verified/ffmpeg

# Stage 5: the service, with production dependencies only. It copies verify's
# marker, so it is built only once verify has passed.
FROM runtime
COPY --from=verify /tmp/verified /tmp/verified
# M1 1.5: tini reaps every child (a browser a killed render left) and passes
# Railway's stop signal on to node. Railway starts the container under its own
# init, so tini isn't PID 1 there: -s registers it as a child subreaper, or it
# warns and reaps nothing (seen in the 2026-11-20 boot log).
ENTRYPOINT ["/usr/bin/tini", "-s", "--"]
# Node 22 runs the TypeScript sources directly; there is no build step.
CMD ["node", "app/main.ts"]
