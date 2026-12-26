/*
 * A message's whole way, against a stand-in for the storage bucket: sent from
 * the form, kept, listed in the inbox, its recording played back; one that
 * looks like a robot's kept apart; and a plain "try again" when nothing could
 * be saved, never a thank-you.
 */

import express from "express";
import type { Server } from "http";
import type { AddressInfo } from "net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ENV } from "./_core/env";
import { fakeBucket } from "./bucket.fixture";
import { makeInboxToken } from "./inboxKey";
import { heldTooLong, registerVoiceQuestRoutes, tidyInbox } from "./voiceQuest";

const { files, state, server: bucketServer } = fakeBucket();

const at = (s: Server) => `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
const listen = (s: { listen: (p: number, f: () => void) => unknown }) => new Promise<void>((done) => void s.listen(0, () => done()));

describe("a message to Rye", () => {
  const env = { AWS_ENDPOINT_URL: "", AWS_REGION: "auto", AWS_ACCESS_KEY_ID: "made-up", AWS_SECRET_ACCESS_KEY: "made-up", AWS_BUCKET_NAME: "box", WHATSAPP_URL: "https://wa.me/15555550100", SIGNAL_URL: "" };
  const was: Record<string, string | undefined> = {};
  const mails: Array<{ subject: string; attachments?: unknown[] }> = [];
  let mailWorks = true;
  const real = globalThis.fetch;
  const wasKey = ENV.resendApiKey;
  let app: Server;
  let cookie = "";

  beforeAll(async () => {
    await listen(bucketServer);
    env.AWS_ENDPOINT_URL = at(bucketServer);
    for (const [k, v] of Object.entries(env)) {
      was[k] = process.env[k];
      process.env[k] = v;
    }
    ENV.resendApiKey = "made-up-for-this-test";
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
      if (!String(url).startsWith("https://api.resend.com")) return real(url, init);
      const mail = JSON.parse(String(init!.body));
      if (mailWorks) mails.push(mail);
      return Promise.resolve(new Response("{}", { status: mailWorks ? 200 : 500 }));
    });
    const x = express();
    x.use(express.json({ limit: "45mb" }));
    registerVoiceQuestRoutes(x);
    await new Promise<void>((done) => (app = x.listen(0, () => done())));
    cookie = `mpe_inbox=${await makeInboxToken()}`;
  });
  afterAll(async () => {
    for (const [k, v] of Object.entries(was)) v === undefined ? delete process.env[k] : (process.env[k] = v);
    ENV.resendApiKey = wasKey;
    vi.unstubAllGlobals();
    await Promise.all([new Promise((d) => app.close(d)), new Promise((d) => bucketServer.close(d))]);
  });
  beforeEach(() => {
    files.clear();
    mails.length = 0;
    state.down = false;
    mailWorks = true;
  });

  const sound = Buffer.from("not really sound, but every byte of it matters");
  let letters = 0; // each one differs by a word: the very same letter is kept once
  const words = (over: object = {}) => ({
    path: "village",
    name: "Marisol",
    email: "marisol@example.com",
    place: `Huila, valley ${++letters}`,
    company: "",
    openMs: 95_000,
    answers: [{ prompt: "Tell me about your land.", text: "Forty hectares and a river." }, { prompt: "What do you dream of?", audio: { mime: "audio/webm;codecs=opus", base64: sound.toString("base64"), seconds: 42 } }],
    ...over,
  });
  const send = async (body: object) => {
    const r = await fetch(`${at(app)}/api/quest`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  const inbox = async () => (await fetch(`${at(app)}/api/inbox`, { headers: { cookie } })).json() as Promise<{ messages: any[]; held: any[] }>;

  it("is kept, mailed with its recording, listed, and played back byte for byte, whole or in part", async () => {
    const sent = await send(words());
    expect(sent.status).toBe(200);
    expect(sent.body.whatsapp).toBe(env.WHATSAPP_URL);
    expect(mails).toHaveLength(1);
    expect(mails[0].attachments).toHaveLength(1);
    const { messages, held } = await inbox();
    expect(held).toEqual([]);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({ id: sent.body.id, name: "Marisol", emailed: true, answers: [{ text: "Forty hectares and a river." }, { clip: 2 }] });
    const clip = `${at(app)}/api/inbox/clip/${sent.body.id}/2`;
    expect(Buffer.from(await (await fetch(clip, { headers: { cookie } })).arrayBuffer())).toEqual(sound);
    const part = await fetch(clip, { headers: { cookie, Range: "bytes=4-9" } });
    expect(part.status).toBe(206);
    expect(Buffer.from(await part.arrayBuffer())).toEqual(sound.subarray(4, 10));
    expect((await fetch(`${at(app)}/api/inbox/${sent.body.id}/heard`, { method: "POST", headers: { cookie, "Content-Type": "application/json" }, body: "{}" })).status).toBe(200);
    expect((await inbox()).messages[0].heard).toBe(true);
  });

  it("is deleted for good when Rye says so, and only that one, and only by Rye", async () => {
    const [one, other] = [await send(words()), await send(words())];
    const drop = (id: string, headers: Record<string, string> = { cookie }) => fetch(`${at(app)}/api/inbox/${id}`, { method: "DELETE", headers });
    expect((await drop(one.body.id, {})).status).toBe(401);
    expect(Array.from(files.keys()).filter((k) => k.startsWith(`inbox/${one.body.id}/`))).toHaveLength(2);
    expect((await drop(one.body.id)).status).toBe(200);
    expect(Array.from(files.keys()).filter((k) => k.includes(one.body.id))).toEqual([]);
    expect((await inbox()).messages.map((m) => m.id)).toEqual([other.body.id]);
    expect((await fetch(`${at(app)}/api/inbox/clip/${one.body.id}/2`, { headers: { cookie } })).status).toBe(404);
    expect((await drop(one.body.id)).status).toBe(404);
    // nothing but a message's own name is ever a message's name
    for (const odd of ["..", "%2e%2e", "-", "inbox"]) expect((await drop(odd)).status).toBe(404);
    expect((await inbox()).messages).toHaveLength(1);
  });

  it("stays in the inbox when the bucket fails half way, and can be deleted again", async () => {
    const { body } = await send(words());
    state.down = true;
    expect((await fetch(`${at(app)}/api/inbox/${body.id}`, { method: "DELETE", headers: { cookie } })).status).toBe(500);
    state.down = false;
    expect((await inbox()).messages.map((m) => m.id)).toEqual([body.id]);
    expect((await fetch(`${at(app)}/api/inbox/${body.id}`, { method: "DELETE", headers: { cookie } })).status).toBe(200);
    expect((await inbox()).messages).toEqual([]);
  });

  it("may come again, word for word, once it was deleted", async () => {
    const letter = words();
    const first = await send(letter);
    await fetch(`${at(app)}/api/inbox/${first.body.id}`, { method: "DELETE", headers: { cookie } });
    const second = await send(letter);
    expect(second.body.id).not.toBe(first.body.id);
    expect((await inbox()).messages.map((m) => m.id)).toEqual([second.body.id]);
  });

  it("is kept once when the very same letter is sent again, and again when a word of it changed", async () => {
    const letter = words({ link: "@marisol on Instagram" });
    const first = await send(letter);
    // the answer got lost on its way back: they press Send it once more, a little later
    expect((await send({ ...letter, openMs: 200_000 })).body).toEqual(first.body);
    expect(mails).toHaveLength(1);
    const { messages } = await inbox();
    expect(messages).toHaveLength(1);
    // the link field's words aren't lost when they aren't a web address
    expect(messages[0]).toMatchObject({ linkWords: "@marisol on Instagram" });
    expect(messages[0].link).toBeUndefined();
    expect((await send({ ...letter, name: "Marisol R." })).body.id).not.toBe(first.body.id);
    // two at the same moment are one too, and one that could not be saved may come again
    const twin = words();
    const [a, b] = await Promise.all([send(twin), send(twin)]);
    expect(a.body.id).toBe(b.body.id);
    const unlucky = words();
    state.down = true;
    mailWorks = false;
    expect((await send(unlucky)).status).toBe(500);
    state.down = false;
    mailWorks = true;
    expect((await send(unlucky)).status).toBe(200);
    expect((await inbox()).messages).toHaveLength(4);
  });

  it("is kept from a visitor whose clock runs five minutes ahead", async () => {
    const sent = await send(words({ openMs: undefined, startedAt: Date.now() + 5 * 60_000 }));
    expect(sent.body.whatsapp).toBeTruthy();
    expect((await inbox()).messages).toHaveLength(1);
  });

  it("is kept apart when it was sent faster than anyone types: no email, no messaging links, still readable", async () => {
    const sent = await send(words({ openMs: 900 }));
    expect(sent.status).toBe(200);
    expect(sent.body).not.toHaveProperty("whatsapp");
    expect(mails).toHaveLength(0);
    const { messages, held } = await inbox();
    expect(messages).toEqual([]);
    expect(held).toHaveLength(1);
    expect(held[0]).toMatchObject({ name: "Marisol", held: true });
    expect((await fetch(`${at(app)}/api/inbox/clip/${held[0].id}/2`, { headers: { cookie } })).status).toBe(200);
  });

  it("has arrived when the email holds all of it, though the bucket is down", async () => {
    state.down = true;
    expect((await send(words())).status).toBe(200);
    expect(mails[0].attachments).toHaveLength(1);
  });

  it("says so when nothing could be saved, and never thanks anyone for it", async () => {
    state.down = true;
    mailWorks = false;
    const sent = await send(words());
    expect(sent.status).toBe(500);
    expect(sent.body).toEqual({ error: expect.stringContaining("couldn't save your message") });
  });

  it("says so when a held message could not be saved either", async () => {
    state.down = true;
    expect((await send(words({ openMs: 900 }))).status).toBe(500);
  });

  it("sends a failed email within the hour, once, past one that can't be read, and clears what was held too long", async () => {
    mailWorks = false;
    const sent = await send(words());
    expect(sent.status).toBe(200); // the bucket has it
    const key = `inbox/${sent.body.id}/meta.json`;
    const meta = JSON.parse(files.get(key)!.body.toString());
    const day = new Date().toISOString().slice(0, 10);
    files.set(key, { type: "application/json", body: Buffer.from(JSON.stringify({ ...meta, createdAt: new Date(Date.now() - 3_600_000).toISOString() })) });
    files.set(`inbox/${day}-0broken/meta.json`, { type: "application/json", body: Buffer.from("{ not json") });
    files.set("held/2020-01-01-old/meta.json", { type: "application/json", body: Buffer.from("{}") });
    files.set(`held/${day}-new/meta.json`, { type: "application/json", body: Buffer.from("{}") });
    mailWorks = true;
    await tidyInbox();
    expect(mails.map((m) => m.subject)).toEqual([expect.stringContaining("Marisol"), "A message is held in the voice inbox"]);
    expect(JSON.parse(files.get(key)!.body.toString()).emailed).toBe(true);
    expect(files.has("held/2020-01-01-old/meta.json")).toBe(false);
    expect(files.has(`held/${day}-new/meta.json`)).toBe(true);
    await tidyInbox();
    expect(mails).toHaveLength(2);
  });

  it("says once that somebody is held, in an email that repeats nothing they wrote, and tries again if it didn't go out", async () => {
    const sent = await send(words({ openMs: 900 }));
    expect(sent.status).toBe(200);
    expect(Array.from(files.keys()).some((k) => k.startsWith("held/"))).toBe(true);
    expect(mails).toHaveLength(0);
    const day = 24 * 3_600_000;
    const tomorrow = Date.now() + day;
    mailWorks = false;
    await tidyInbox(tomorrow);
    mailWorks = true;
    await tidyInbox(tomorrow);
    await tidyInbox(tomorrow + 3_600_000);
    expect(mails).toHaveLength(1);
    expect(mails[0].subject).toBe("A message is held in the voice inbox");
    for (const theirs of ["Marisol", "marisol@example.com", "Forty hectares"]) expect(JSON.stringify(mails[0])).not.toContain(theirs);
    expect((await inbox()).held).toHaveLength(1);
    // another one the same day waits for the next day's note, and is in it
    await send(words({ openMs: 900, name: "Second" }));
    await tidyInbox(tomorrow + 2 * 3_600_000);
    expect(mails).toHaveLength(1);
    await tidyInbox(tomorrow + day);
    expect(mails.map((m) => m.subject)).toEqual(["A message is held in the voice inbox", "A message is held in the voice inbox"]);
  });

  it("leaves room in the day's emails for the link that opens the inbox: a flood is kept, and its emails wait for the next day", async () => {
    const short = () => words({ answers: [{ prompt: "Tell me about your land.", text: "A river." }] });
    for (let i = 0; i < 64; i++) expect((await send(short())).status).toBe(200);
    expect((await inbox()).messages).toHaveLength(64);
    const today = mails.length;
    expect(today).toBeGreaterThan(40);
    expect(today).toBeLessThanOrEqual(60);
    expect((await fetch(`${at(app)}/api/inbox/link`, { method: "POST" })).status).toBe(200);
    await vi.waitFor(() => expect(mails).toHaveLength(today + 1));
    // an email that is a message's only copy goes out all the same
    state.down = true;
    expect((await send(words())).status).toBe(200);
    expect(mails).toHaveLength(today + 2);
    state.down = false;
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 25 * 3_600_000 });
    try {
      await tidyInbox();
    } finally {
      vi.useRealTimers();
    }
    expect(mails).toHaveLength(2 + 64);
    expect((await inbox()).messages.every((m) => m.emailed)).toBe(true);
  });

  it("clears a held message after thirty days, and never touches the inbox", () => {
    const now = Date.parse("2026-12-23T12:00:00Z");
    expect(heldTooLong("held/2026-11-20-abc/meta.json", now)).toBe(true);
    expect(heldTooLong("held/2026-12-01-abc/clip-1.webm", now)).toBe(false);
    for (const k of ["inbox/2020-01-01-abc/meta.json", "multiplayer/held/2020-01-01-abc/meta.json", "held/whatever/meta.json"]) expect(heldTooLong(k, now), k).toBe(false);
  });
});
