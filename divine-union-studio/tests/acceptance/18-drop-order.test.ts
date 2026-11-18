// M1 acceptance test 18 (docs/plans/m1-drop-and-uplevel.md, package 1.1):
// Rye drops three videos on the drop page and taps Send before the last one
// is done. Every byte goes to (fake) R2 on presigned URLs; the server checks
// and completes. The order is submitted once the last file is safe, Telegram
// says so in one message, each file is an uploads row with origin web, and
// the order's flow takes them: normalize first (M1 1.3: transcription waits
// for the 48 kHz FLAC it makes), while the story brain and cut leave them alone.
import { and, eq } from "drizzle-orm";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterEach, beforeEach, expect, test } from "vitest";
import { closeHttpServer, listen, makeHttpServer } from "../../app/http.ts";
import { CSRF_COOKIE, CSRF_HEADER, SESSION_COOKIE } from "../../app/web/auth.ts";
import { webRoutes } from "../../app/web/routes.ts";
import { jobs, uploads } from "../../shared/db/schema.ts";
import { getOrder } from "../../shared/orders.ts";
import { command } from "../helpers/events.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { sourceFile } from "../helpers/orders.ts";

const PART = 1000;
let t: TestApp;
let server: Server;
let base: string;

beforeEach(async () => {
  t = await makeTestApp();
  const web = webRoutes(t.app.ctx.deps, { partSize: PART, staticDir: null });
  if (!web) throw new Error("the web routes should be on: the test config has a secret");
  server = makeHttpServer({ role: "all", sha: null, pingDb: async () => undefined }, web.routes, web.web);
  base = `http://127.0.0.1:${((await listen(server, 0)) as AddressInfo).port}`;
});
afterEach(async () => {
  await closeHttpServer(server);
  await t.cleanup();
});

/** Rye's browser: the cookies from /enter, and the CSRF header on every change. */
async function signIn(): Promise<(path: string, init?: { method?: string; body?: unknown; raw?: string }) => Promise<Response>> {
  await t.app.handle(command("drop", "regen-civics"));
  const msg = t.messenger.find(/drop link for Regen Civics/);
  const link = /https:\/\/studio\.test\/enter\?t=\S+/.exec(msg?.text ?? "")?.[0] ?? "";
  expect(link).not.toBe("");
  const res = await fetch(link.replace("https://studio.test", base), { redirect: "manual" });
  expect(res.status).toBe(303);
  expect(res.headers.get("location")).toBe("/drop?lane=regen-civics");
  const jar = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  const csrf = /studio_csrf=([^;]+)/.exec(jar)?.[1] ?? "";
  expect(jar).toContain(`${SESSION_COOKIE}=`);
  expect(jar).toContain(`${CSRF_COOKIE}=`);
  return (path, init = {}) =>
    fetch(`${base}${path}`, {
      method: init.method ?? "GET",
      headers: { cookie: jar, [CSRF_HEADER]: decodeURIComponent(csrf), "content-type": init.raw ? "application/xml" : "application/json" },
      ...(init.raw !== undefined ? { body: init.raw } : init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    });
}

test("three files through the drop page's routes become an order, uploads with origin web, and transcribe jobs only", async () => {
  const api = await signIn();
  const session = await (await api("/api/session")).json();
  expect(session.lastLane).toBe("divine-union");
  expect(session.draft).toBeNull();
  expect(session.lanes.find((l: { id: string }) => l.id === "regen-civics").defaults).toEqual({ shorts: true, longform: true, rush: false });

  const created = await (await api("/api/orders", { method: "POST", body: { lane: "regen-civics", toggles: { shorts: true, longform: true, rush: false } } })).json();
  const orderId: string = created.orderId;
  expect(created.order.status).toBe("draft");

  const files = [sourceFile("IMG_0001.MOV", 2500), sourceFile("IMG_0002.MOV", 1800), sourceFile("IMG_0003.MOV", 900)];
  const tickets: { fileId: string; status: string; role: string; partSize: number; parts: unknown[] }[] = [];
  for (const f of files) {
    const res = await api(`/api/orders/${orderId}/files`, { method: "POST", body: f.input });
    expect(res.status).toBe(200);
    tickets.push(await res.json());
  }
  for (const k of tickets) expect(k).toMatchObject({ status: "uploading", role: "source", partSize: PART, parts: [] });

  // The browser PUTs each part to its presigned URL.
  async function putFile(i: number): Promise<{ n: number; etag: string }[]> {
    const f = files[i]!;
    const parts = Math.ceil(f.input.size / PART);
    const signed = await (await api(`/api/files/${tickets[i]!.fileId}/parts`, { method: "POST", body: { parts: Array.from({ length: parts }, (_, j) => j + 1) } })).json();
    const out = [];
    for (const { n, url } of signed.urls) out.push({ n, etag: await t.s3.put(url, f.body.subarray((n - 1) * PART, n * PART)) });
    return out;
  }

  const first = await api(`/api/files/${tickets[0].fileId}/complete`, { method: "POST", body: { parts: await putFile(0) } });
  expect((await first.json()).file.status).toBe("complete");
  const second = await api(`/api/files/${tickets[1].fileId}/complete`, { method: "POST", body: { parts: await putFile(1) } });
  expect((await second.json()).submitted).toBe(false);

  // Brief and Send while the third is still on its way.
  await api(`/api/orders/${orderId}/brief`, { method: "POST", body: { text: "Regen Civics shorts from the garden walk, no music" } });
  const send = await (await api(`/api/orders/${orderId}/submit`, { method: "POST" })).json();
  expect(send).toMatchObject({ submitted: false, waitingFor: { files: 1, brief: false } });
  expect(t.messenger.find(/^Order /)).toBeUndefined();

  // The third goes the way Uppy sends it: ListParts and Complete in S3's XML.
  const parts = await putFile(2);
  const listed = await (await api(`/api/files/${tickets[2].fileId}/s3/parts`)).text();
  expect(listed).toContain("<PartNumber>1</PartNumber>");
  const xml = `<CompleteMultipartUpload>${parts.map((p) => `<Part><PartNumber>${p.n}</PartNumber><ETag>${p.etag.replace(/"/g, "")}</ETag></Part>`).join("")}</CompleteMultipartUpload>`;
  const done = await api(`/api/files/${tickets[2].fileId}/s3/complete`, { method: "POST", raw: xml });
  expect(done.status).toBe(200);
  expect(await done.text()).toContain("<CompleteMultipartUploadResult>");

  const order = await getOrder(t.db, orderId);
  expect(order?.status).toBe("submitted");
  const acks = t.messenger.texts().filter((s) => s.startsWith("Order "));
  expect(acks).toEqual([`Order ${order?.seq}: 3 videos, 0.0 GB, brief: 'Regen Civics shorts from the garden walk, no music'. Planning now.`]);

  const rows = await t.db.select().from(uploads).where(eq(uploads.orderId, orderId));
  expect(rows).toHaveLength(3);
  for (const [i, r] of rows.sort((a, b) => a.filename!.localeCompare(b.filename!)).entries()) {
    expect(r).toMatchObject({ origin: "web", lane: "regen-civics", status: "received", contentHash: null, bytes: files[i]!.input.size });
    expect(t.blobs.objects.get(r.r2Key)?.body.equals(files[i]!.body)).toBe(true);
    expect(r.r2Key).toMatch(new RegExp(`^raw/regen-civics/${orderId}/[0-9A-Z]{26}\\.mov$`));
  }

  // The pipeline: the order's flow normalizes each video (and queues its mezzanine); transcription
  // waits for the FLAC normalize makes (M1 1.3; these fake bytes never make one); the story brain
  // and cut never take them.
  await t.app.drain();
  const kinds = (await t.db.select({ kind: jobs.kind, subject: jobs.subject }).from(jobs)).filter((j) => rows.some((r) => r.sourceId === j.subject));
  expect(kinds.map((k) => k.kind).sort()).toEqual(["mezz", "mezz", "mezz", "normalize", "normalize", "normalize"]);
  for (const r of rows) {
    const [after] = await t.db.select().from(uploads).where(and(eq(uploads.sourceId, r.sourceId)));
    expect(after?.status).toBe("received");
  }
  expect(t.transcriber.calls).toHaveLength(0);
  expect(t.agent.requests).toHaveLength(0);
  expect(t.renderer.shorts).toHaveLength(0);
  expect(t.messenger.cards()).toHaveLength(0);
  // Nothing went through the bot: the only messages are the link and the ack.
  expect(t.messenger.texts().filter((s) => !/drop link|^Order /.test(s))).toEqual([]);
});

test("without the session or the CSRF header, nothing changes", async () => {
  expect((await fetch(`${base}/api/session`)).status).toBe(401);
  expect((await fetch(`${base}/api/orders`, { method: "POST", body: "{}" })).status).toBe(401);
  const api = await signIn();
  const jar = (await (await api("/api/session")).json()).csrf;
  expect(typeof jar).toBe("string");
  const noHeader = await fetch(`${base}/api/orders`, { method: "POST", body: JSON.stringify({ lane: "regen-civics", toggles: {} }) });
  expect(noHeader.status).toBe(401);
  const created = await api("/api/orders", { method: "POST", body: { lane: "regen-civics", toggles: {} } });
  expect(created.status).toBe(200);
  const bad = await api("/api/orders", { method: "POST", body: { lane: "nope", toggles: {} } });
  expect([bad.status, (await bad.json()).code]).toEqual([400, "bad_lane"]);
});
