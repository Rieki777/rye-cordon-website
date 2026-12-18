// The Studio's web pages (M1 1.1 the drop page; 1.7 the review room).
// pnpm web:build writes web/dist, which the api role serves. pnpm web:dev runs
// Vite on 5173 and hands /api and /enter to the app on PORT (default 3000), so
// the page is same-origin with its API in dev too.
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const app = `http://localhost:${process.env.PORT ?? "3000"}`;

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  plugins: [react()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    // The page's CSP allows no inline script.
    modulePreload: { polyfill: false },
    assetsInlineLimit: 0,
  },
  server: {
    port: 5173,
    proxy: { "/api": app, "/enter": app },
  },
});
