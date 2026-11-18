import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // M1 1.7: the page's component tests live beside it (jsdom, set per file).
    include: ["tests/**/*.test.ts", "web/src/**/*.test.tsx"],
    globalSetup: ["tests/setup/mysql.ts"],
    pool: "forks",
    // Every test file shares one MySQL; unbounded parallelism on a busy
    // machine turns lock waits into 30 s timeouts. Cap the workers
    // (override with VITEST_MAX_WORKERS) and give tests a little more time.
    maxWorkers: Number(process.env.VITEST_MAX_WORKERS ?? 4),
    testTimeout: 45_000,
    hookTimeout: 120_000,
  },
});
