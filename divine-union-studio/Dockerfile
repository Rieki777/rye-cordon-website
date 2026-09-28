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

# Stage 3: the service.
FROM node:22-bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg fonts-inter ca-certificates libssl3 zlib1g \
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
COPY . .
# Node 22 runs the TypeScript sources directly; there is no build step.
CMD ["node", "app/main.ts"]
