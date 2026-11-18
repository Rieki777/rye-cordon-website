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
RUN pnpm web:build

# Stage 2b (M1 1.3): deep-filter, DeepFilterNet3's CLI, tier A's denoiser.
# The pinned release binary, checked against DEEP_FILTER_SHA256 before it is
# kept. Until a person has downloaded the release once, checked it and set the
# hash (spike S4, docs/plans/wp-1.3-enhance.md), the hash is empty, nothing is
# installed, and tier A denoises with ffmpeg's afftdn at the same cap; /check
# says which. The asset name is the release's Linux x86-64 musl build.
FROM debian:bookworm-slim AS deepfilter
ARG DEEP_FILTER_VERSION=0.5.6
ARG DEEP_FILTER_SHA256=
RUN apt-get update  && apt-get install -y --no-install-recommends ca-certificates curl  && rm -rf /var/lib/apt/lists/*
RUN mkdir -p /out  && if [ -n "$DEEP_FILTER_SHA256" ]; then       curl -fsSL -o /out/deep-filter "https://github.com/Rikorose/DeepFilterNet/releases/download/v${DEEP_FILTER_VERSION}/deep-filter-${DEEP_FILTER_VERSION}-x86_64-unknown-linux-musl"       && echo "${DEEP_FILTER_SHA256}  /out/deep-filter" | sha256sum -c -       && chmod +x /out/deep-filter       && /out/deep-filter --help > /out/help.txt;     else       echo "DEEP_FILTER_SHA256 is not set: no deep-filter in this image; tier A uses afftdn" > /out/README;     fi
# The face model (spike S5: YuNet for onnxruntime-node) joins this stage, with
# its own SHA-256 check, once Rye approves the download.

# Stage 3: what the service runs on. Debian trixie, for its ffmpeg 7.1 (the
# renderer stays valid on bookworm's 5.1 too). The two binaries above are built
# on bookworm and run on trixie's newer glibc and OpenSSL 3 (libssl3t64); the
# ldd step fails the build if either one needs a library this image lacks.
FROM node:22-trixie-slim AS runtime
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg fonts-inter ca-certificates libssl3t64 zlib1g \
 && rm -rf /var/lib/apt/lists/*
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 NODE_ENV=production \
    WHISPER_BIN=/usr/local/bin/whisper-cli WHISPER_MODEL=/models/ggml-base.en.bin
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile --prod
COPY --from=whisper /whisper/build/bin/whisper-cli /usr/local/bin/whisper-cli
COPY --from=whisper /models/ggml-base.en.bin /models/ggml-base.en.bin
COPY --from=botapi /botapi/build/telegram-bot-api /usr/local/bin/telegram-bot-api
COPY --from=deepfilter /out/ /opt/deepfilter/
RUN if [ -f /opt/deepfilter/deep-filter ]; then ln -s /opt/deepfilter/deep-filter /usr/local/bin/deep-filter; fi
RUN for bin in /usr/local/bin/telegram-bot-api /usr/local/bin/whisper-cli; do \
      ldd "$bin"; \
      if ldd "$bin" | grep -q "not found"; then echo "$bin needs a library this image lacks" >&2; exit 1; fi; \
    done
COPY . .
# M1 1.1: drop. The built page, served by the api role.
COPY --from=web /build/web/dist ./web/dist

# Stage 4: the renderer's integration tests, on this image's own ffmpeg, with
# the dev dependencies they need. DU_REQUIRE_MEDIA_TOOLS turns a missing tool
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
# Node 22 runs the TypeScript sources directly; there is no build step.
CMD ["node", "app/main.ts"]
