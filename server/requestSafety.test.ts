/*
 * Requests that used to break things: a malformed escape in a /storage path
 * or in the inbox cookie threw inside an async handler, and Node exited.
 * Plus the crawl and content-type rules the QA sweep found off.
 */

import express from "express";
import { readFileSync } from "fs";
import type { AddressInfo } from "net";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { staticContentType } from "./_core/http";
import { registerStorageRoutes, storageKey } from "./storage";
import { readCookie } from "./voiceQuest";

describe("storage keys", () => {
  it("reads this site's own keys", () => {
    expect(storageKey("multiplayer/a%20b.webp")).toBe("multiplayer/a b.webp");
  });
  it("refuses other prefixes, traversal and malformed escapes without throwing", () => {
    expect(storageKey("other/x.png")).toBeNull();
    expect(storageKey("multiplayer/../secret")).toBeNull();
    expect(storageKey("multiplayer/%zz")).toBeNull();
    expect(storageKey("%E0%A4%A")).toBeNull();
  });
});

describe("a malformed /storage path", () => {
  let base = "";
  let server: ReturnType<ReturnType<typeof express>["listen"]>;
  beforeAll(async () => {
    const app = express();
    registerStorageRoutes(app);
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => resolve());
    });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  it("answers 404 and the server keeps serving", async () => {
    const bad = await fetch(`${base}/storage/multiplayer/%25zz`);
    expect(bad.status).toBe(404);
    const again = await fetch(`${base}/storage/other/x.png`);
    expect(again.status).toBe(404);
  });
});

describe("inbox cookie", () => {
  const req = (cookie: string) => ({ headers: { cookie } });
  it("reads a cookie", () => {
    expect(readCookie(req("a=1; mpe_inbox=tok%2Ben"), "mpe_inbox")).toBe("tok+en");
  });
  it("treats a malformed escape as no cookie", () => {
    expect(readCookie(req("mpe_inbox=%"), "mpe_inbox")).toBeUndefined();
  });
});

describe("static content types", () => {
  it("names AVIF and the web manifest", () => {
    expect(staticContentType("/app/dist/public/images/paintings/coastal-mobile.avif")).toBe("image/avif");
    expect(staticContentType("C:\\dist\\site.webmanifest")).toBe("application/manifest+json");
    expect(staticContentType("/x/y.webp")).toBeUndefined();
  });
});

describe("robots.txt", () => {
  const robots = readFileSync(path.resolve(import.meta.dirname, "../client/public/robots.txt"), "utf8");
  const rules = robots
    .split(/\r?\n/)
    .map((l) => l.match(/^Disallow:\s*(\S+)/)?.[1])
    .filter((r): r is string => !!r);
  // Google's matching: a prefix, with $ anchoring the end
  const blocked = (p: string) =>
    rules.some((r) => (r.endsWith("$") ? p === r.slice(0, -1) : p.startsWith(r)));

  it("keeps the wedding pages and the inbox out", () => {
    expect(blocked("/w")).toBe(true);
    expect(blocked("/w/abc/design")).toBe(true);
    expect(blocked("/inbox")).toBe(true);
  });
  it("lets crawlers reach /work-with-me and the other public pages", () => {
    for (const p of ["/work-with-me", "/", "/roles", "/games", "/speaking"]) expect(blocked(p)).toBe(false);
  });
});
