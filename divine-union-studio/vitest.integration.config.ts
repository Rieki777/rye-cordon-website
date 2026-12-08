import { defineConfig } from "vitest/config";

// The renderer's integration tests alone: real ffmpeg on generated media, and
// no database. The image's verify stage runs these on the image's own ffmpeg
// (pnpm test:integration), so a renderer that fails there fails the build.
export default defineConfig({
  test: {
    include: ["tests/integration/**/*.test.ts"],
    pool: "forks",
    testTimeout: 120_000,
    hookTimeout: 300_000,
  },
});
