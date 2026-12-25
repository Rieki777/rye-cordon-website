import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { defineConfig } from "vite";

const here = import.meta.dirname;

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(here, "client", "src"),
      "@shared": path.resolve(here, "shared"),
    },
  },
  envDir: here,
  root: path.resolve(here, "client"),
  publicDir: path.resolve(here, "client", "public"),
  build: {
    outDir: path.resolve(here, "dist/public"),
    emptyOutDir: true,
    // the server reads this list to name each page's code in its HTML (server/pageCode.ts)
    manifest: true,
  },
  server: {
    fs: {
      strict: true,
      deny: ["**/.*"],
    },
  },
});
