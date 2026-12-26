/*
 * My letters: the form mails a link and puts nobody on the list, and only a
 * press on the page that link opens does. Walked over HTTP from end to end,
 * with stand-ins for the mail service and for the storage the list lives in;
 * then the list as Rye sees it, and what the page itself must be: private, and
 * named nowhere.
 */

import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { createHash } from "crypto";
import express from "express";
import fs from "fs";
import { EncryptJWT } from "jose";
import type { AddressInfo } from "net";
import os from "os";
import path from "path";
import { inspect } from "util";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { metaFor, publicPages } from "../shared/pageMeta";
import { createContext } from "./_core/context";
import { ENV } from "./_core/env";
import { fakeBucket } from "./bucket.fixture";
import { tidyTarget } from "./_core/http";
import { serveStatic } from "./_core/vite";
import { sitemapXml } from "./feeds";
import { isInboxToken, makeInboxToken, makeSignInKey, useSignInKey } from "./inboxKey";
import { joinTheList, registerLetterListRoutes } from "./letterList";
import { LETTER_MAILS_A_DAY, LINK_DAYS, mailboxOf, makeYesKey, readYesKey, yesMail } from "./letters";
import { llmsFullText } from "./llms";
import { appRouter, NEWSLETTER_PER_DAY, NEWSLETTER_PER_HOUR } from "./routers";
import { registerVoiceQuestRoutes } from "./voiceQuest";
import { readTakedown, signTakedown } from "./wedding/commons";
import { signingSecret } from "./wedding/secret";
import { readMagic, readSwitch, signMagic, signSwitch } from "./wedding/session";

const { files, state, server: bucketServer, open: openBucket } = fakeBucket();
const people = () => Array.from(files).filter(([key]) => key.startsWith("inbox/letters/")).map(([, f]) => JSON.parse(f.body.toString()) as { email: string; since: string });
const onIt = () => people().map((p) => p.email);

const ADA = "ada.lovelace@example.com";

describe("the key in the link", () => {
  it("gives back the address it was made for, and shows it to nobody", async () => {
    const key = await makeYesKey(ADA);
    expect(await readYesKey(key)).toEqual({ email: ADA, old: false });
    const seen = [key, decodeURIComponent(key), ...key.split(".").map((part) => Buffer.from(part, "base64url").toString("latin1"))].join("\n");
    // her surname and the host, not "ada": a key is random, and three letters turn up in one by chance
    expect(seen).not.toMatch(/lovelace|example/i);
    expect(key).toMatch(/^[\w.-]+$/); // nothing a mail program would change on the way
  });
  it("runs out, and still says whose it was", async () => {
    expect(await readYesKey(await makeYesKey(ADA, -1))).toEqual({ email: ADA, old: true });
  });
  it("is nothing once it is cut, changed or made up", async () => {
    const key = await makeYesKey(ADA);
    const changed = key.slice(0, -12) + (key.at(-12) === "A" ? "B" : "A") + key.slice(-11);
    for (const x of [key.slice(0, -5), key.slice(20), changed, "", "nonsense", "a.b.c.d.e"]) expect(await readYesKey(x), x).toBeNull();
    // made with the site's secret as it is: these links have one of their own
    const plain = await new EncryptJWT({ email: ADA }).setProtectedHeader({ alg: "dir", enc: "A256GCM" }).setExpirationTime("7d").encrypt(createHash("sha256").update(signingSecret()).digest());
    expect(await readYesKey(plain)).toBeNull();
  });
  it("is never taken for a key of another kind, nor one of those for it", async () => {
    const others = [await makeSignInKey(), await makeInboxToken(), await signSwitch("wid-test-0001"), await signTakedown("abcdefghijkl"), await signMagic("wid-test-0001", "a", "x")];
    for (const other of others) expect(await readYesKey(other)).toBeNull();
    const key = await makeYesKey(ADA);
    expect(await isInboxToken(key)).toBe(false);
    for (const read of [useSignInKey, readSwitch, readTakedown, readMagic]) expect(await read(key), read.name).toBeNull();
  });
});

describe("the email", () => {
  const link = "https://multiplayer.earth/letters#yes=the-key";
  const mail = yesMail(link);
  it("says what it is about and that nothing happens by itself, in both its versions, and leads to one place", () => {
    for (const part of [mail.text, mail.html]) {
      expect(part).toContain("infrequent letters on game design for Earth");
      expect(part).toContain("do nothing and nothing happens");
      expect(part).toContain(`in ${LINK_DAYS} days`);
      expect(part.match(/https?:\/\/[^\s"<]+/g)).toEqual([link]);
      expect(part).not.toMatch(/[\u2013\u2014]|[a-z.]!/); // how I write
    }
  });
  it("promises no single press anywhere: it takes one in the email and one on the page", () => {
    for (const part of [mail.subject, mail.text, mail.html]) expect(part).not.toMatch(/\bone press\b/i);
  });
  it("counts nobody: no picture, no file, no code from anywhere", () => {
    expect(mail.html).not.toMatch(/<(?:img|link|script|style|iframe)|url\(|utm_/i);
  });
});

it("knows one mailbox by any of its spellings", () => {
  for (const x of ["Ada.Lovelace@Example.com", "ada.lovelace+letters@example.com", "ADA.LOVELACE+a+b@EXAMPLE.COM"]) expect(mailboxOf(x)).toBe(ADA);
  for (const x of ["made.up.for.this.test@gmail.com", "madeupforthistest+x@googlemail.com"]) expect(mailboxOf(x)).toBe("madeupforthistest@gmail.com");
  for (const host of ["proton.me", "pm.me", "protonmail.com", "protonmail.ch"]) for (const name of ["made-up_for.this-test", "MadeUpForThisTest+x"]) expect(mailboxOf(`${name}@${host}`)).toBe("madeupforthistest@proton.me");
  expect(mailboxOf("adalovelace@example.com")).not.toBe(ADA); // elsewhere a dot is a dot
  expect(mailboxOf("ada_love-lace@example.com")).toBe("ada_love-lace@example.com");
  expect(mailboxOf("+x@example.com")).toBe("+x@example.com");
});

describe("joining, over HTTP", () => {
  const mails: Array<{ from: string; to: string[]; reply_to?: string; subject: string; text: string; html: string }> = [];
  let mail: "ok" | "refused" | "gone" = "ok";
  const logged: string[] = [];
  const real = globalThis.fetch;
  const was = { key: ENV.resendApiKey, live: ENV.isProduction, env: {} as Record<string, string | undefined> };
  let server: ReturnType<ReturnType<typeof express>["listen"]>;
  let base = "";

  beforeAll(async () => {
    for (const [k, v] of Object.entries(await openBucket())) {
      was.env[k] = process.env[k];
      process.env[k] = v;
    }
    ENV.isProduction = true; // the log and the links as the live site has them
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (!String(url).startsWith("https://api.resend.com")) return real(url, init);
      const body = JSON.parse(String(init!.body));
      if (mail === "gone") throw new TypeError("fetch failed");
      // what the mail service says about an address repeats it
      if (mail === "refused") return new Response(JSON.stringify({ name: "validation_error", message: `Invalid \`to\` field: ${body.to[0]}` }), { status: 422 });
      mails.push(body);
      return new Response("{}", { status: 200 });
    });
    for (const how of ["log", "info", "warn", "error", "debug"] as const) vi.spyOn(console, how).mockImplementation((...x) => void logged.push(x.map((y) => inspect(y, { depth: 9 })).join(" ")));
    const app = express();
    app.set("trust proxy", 1); // so that a test can come from any connection
    app.use(express.json());
    registerVoiceQuestRoutes(app);
    registerLetterListRoutes(app);
    app.use("/api/trpc", createExpressMiddleware({ router: appRouter, createContext }));
    await new Promise<void>((done) => (server = app.listen(0, () => done())));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  beforeEach(() => {
    ENV.resendApiKey = "made-up-for-this-test";
    mail = "ok";
    mails.length = 0;
    files.clear();
    state.down = false;
  });
  afterEach(() => void vi.useRealTimers());
  afterAll(async () => {
    ENV.resendApiKey = was.key;
    ENV.isProduction = was.live;
    for (const [k, v] of Object.entries(was.env)) v === undefined ? delete process.env[k] : (process.env[k] = v);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    await Promise.all([new Promise((done) => server.close(done)), new Promise((done) => bucketServer.close(done))]);
  });

  let connections = 0;
  const elsewhere = () => `198.51.100.${++connections}`;
  /** what the server says: its answer, or the code of what went wrong */
  const call = async (what: "subscribe" | "confirm", input: object, from = elsewhere()) => {
    const r = await fetch(`${base}/api/trpc/newsletter.${what}`, { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": from }, body: JSON.stringify({ json: input }) });
    const whole = await r.text();
    const body = JSON.parse(whole);
    return { status: r.status, says: body.result?.data.json ?? body.error.json.data.code, whole };
  };
  const ask = (email: string, from?: string) => call("subscribe", { email }, from);
  const press = (key: string, from?: string) => call("confirm", { key }, from);
  const keyIn = (m: { text: string }) => m.text.match(/^https:\/\/multiplayer\.earth\/letters#yes=(\S+)$/m)![1];
  const later = (ms: number) => {
    const now = Date.now() + ms;
    vi.useRealTimers(); // the clock can only be set anew
    vi.useFakeTimers({ toFake: ["Date"], now });
  };
  const MINUTE = 60_000;
  const DAY = 24 * 60 * MINUTE;

  it("sends no email while there is no list to put anybody on, and the log says why", async () => {
    const nobody = async () => {
      expect((await ask("early@example.com")).says).toBe("SERVICE_UNAVAILABLE");
      expect(mails).toHaveLength(0);
      return logged.at(-1);
    };
    const name = process.env.AWS_BUCKET_NAME;
    delete process.env.AWS_BUCKET_NAME;
    try {
      expect(await nobody()).toContain("AWS_BUCKET_NAME");
    } finally {
      process.env.AWS_BUCKET_NAME = name;
    }
    state.down = true;
    expect(await nobody()).toContain("AccessDenied");
    expect((await press(await makeYesKey("early@example.com", -20))).says).toBe("SERVICE_UNAVAILABLE");
    expect(mails).toHaveLength(0);
    state.down = false;
    expect((await ask("early@example.com")).says).toEqual({ success: true });
  });

  it("mails a link to the address and puts nobody on the list", async () => {
    expect((await ask(ADA)).says).toEqual({ success: true });
    expect(mails).toHaveLength(1);
    expect(mails[0].to).toEqual([ADA]);
    expect(mails[0].from).toBe(ENV.emailFrom);
    expect(mails[0].html).toContain(keyIn(mails[0]));
    expect(onIt()).toEqual([]);
  });

  it("puts the address on the list at the press, once, however often it is pressed", async () => {
    await ask("grace@example.com");
    const key = keyIn(mails[0]);
    expect((await press(key)).says).toEqual({ is: "joined" });
    expect(onIt()).toEqual(["grace@example.com"]);
    expect((await press(key)).says).toEqual({ is: "already" });
    expect(onIt()).toEqual(["grace@example.com"]);
    // no address stands in the name of a file
    expect(Array.from(files.keys()).join()).not.toMatch(/grace|example/);
  });

  it("leaves whoever is on the list there, under any spelling, and gives nobody away", async () => {
    await joinTheList("on@example.com", new Date("2026-11-01"));
    const before = JSON.stringify(people());
    // the same answer about somebody on it and somebody new
    const answers = [await ask("on@example.com"), await ask("new@example.com"), await ask("new@example.com")];
    expect(new Set(answers.map((a) => a.whole)).size).toBe(1);
    expect(JSON.stringify(people())).toBe(before);
    expect((await press(keyIn(mails[0]))).says).toEqual({ is: "already" });
    expect((await press(await makeYesKey("On+again@Example.com"))).says).toEqual({ is: "already" });
    expect(JSON.stringify(people())).toBe(before);
  });

  it("answers an old link with a fresh one in the same mailbox, and one it can't read by saying so", async () => {
    expect((await press(await makeYesKey("late@example.com", -20))).says).toEqual({ is: "old" });
    expect(onIt()).toEqual([]);
    expect(mails.map((m) => m.to)).toEqual([["late@example.com"]]);
    expect((await press(keyIn(mails[0]).slice(0, -4))).says).toEqual({ is: "damaged" });
    expect((await press(keyIn(mails[0]))).says).toEqual({ is: "joined" });
  });

  it("tells somebody who is on the list so from an old link too, and mails them nothing", async () => {
    await joinTheList("stayed@example.com");
    expect((await press(await makeYesKey("stayed@example.com", -20))).says).toEqual({ is: "already" });
    expect(mails).toHaveLength(0);
  });

  it("says so when the email could not go out, keeps nothing, and lets them try again at once", async () => {
    for (const trouble of ["refused", "gone"] as const) {
      mail = trouble;
      expect((await ask("unlucky@example.com")).says).toBe("SERVICE_UNAVAILABLE");
      expect((await press(await makeYesKey("unlucky@example.com", -20))).says).toBe("SERVICE_UNAVAILABLE");
    }
    mail = "ok";
    ENV.resendApiKey = "";
    expect((await ask("unlucky@example.com")).says).toBe("SERVICE_UNAVAILABLE");
    expect(mails).toHaveLength(0);
    expect(onIt()).toEqual([]);
    ENV.resendApiKey = "made-up-for-this-test";
    expect((await ask("unlucky@example.com")).says).toEqual({ success: true });
    expect(mails).toHaveLength(1);
  });

  it("says so when the list can't be reached, and the same link works afterwards", async () => {
    await ask("patient@example.com");
    state.down = true;
    expect((await press(keyIn(mails[0]))).says).toBe("SERVICE_UNAVAILABLE");
    state.down = false;
    expect((await press(keyIn(mails[0]))).says).toEqual({ is: "joined" });
  });

  it("refuses what is no address", async () => {
    for (const x of ["not-an-email", "", "a@b", "two@example.com, three@example.com"]) expect((await ask(x)).says, x).toBe("BAD_REQUEST");
    expect(mails).toHaveLength(0);
  });

  it("writes to one mailbox once in a quarter of an hour, three times while the links are good, and always answers the same", async () => {
    const first = await ask("target@example.com");
    // at the same moment, from everywhere, under every spelling
    const crowd = await Promise.all(["target@example.com", "TARGET@example.com", "target+a@example.com", "target+b@example.com"].map((x) => ask(x)));
    for (const a of crowd) expect(a.whole).toBe(first.whole);
    expect(mails).toHaveLength(1);
    const gaps = [16 * MINUTE, 16 * MINUTE, 16 * MINUTE, 2 * DAY];
    const sent = [];
    for (const gap of gaps) {
      later(gap);
      expect((await ask("target@example.com")).whole).toBe(first.whole);
      sent.push(mails.length);
    }
    expect(sent).toEqual([2, 3, 3, 3]);
    // the last of the three still opens, and once the links have run out there may be another
    expect((await press(keyIn(mails[2]))).says).toEqual({ is: "joined" });
    later(LINK_DAYS * DAY);
    await ask("target@example.com");
    expect(mails).toHaveLength(4);
  });

  it("two asks at one moment share one email, and hear the same about it", async () => {
    mail = "gone";
    expect((await Promise.all([ask("twin@example.com"), ask("twin@example.com")])).map((a) => a.says)).toEqual(["SERVICE_UNAVAILABLE", "SERVICE_UNAVAILABLE"]);
    mail = "ok";
    expect((await Promise.all([ask("twin@example.com"), ask("twin@example.com")])).map((a) => a.says)).toEqual([{ success: true }, { success: true }]);
    expect(mails).toHaveLength(1);
  });

  it(`takes ${NEWSLETTER_PER_HOUR} asks an hour and ${NEWSLETTER_PER_DAY} a day from one connection, and goes on answering the others`, async () => {
    later(20 * DAY); // a day of its own
    const here = elsewhere();
    let n = 0;
    const round = async () => {
      const said = [];
      for (let i = 0; i <= NEWSLETTER_PER_HOUR; i++) said.push((await ask(`crowd${n++}@example.com`, here)).says);
      return said.filter((s) => s !== "TOO_MANY_REQUESTS").length;
    };
    expect(await round()).toBe(NEWSLETTER_PER_HOUR);
    later(61 * MINUTE);
    expect(await round()).toBe(NEWSLETTER_PER_DAY - NEWSLETTER_PER_HOUR);
    later(61 * MINUTE);
    expect(await round()).toBe(0);
    expect(mails).toHaveLength(NEWSLETTER_PER_DAY);
    expect((await ask("neighbor@example.com")).says).toEqual({ success: true });
    later(DAY);
    expect((await ask("crowd@example.com", here)).says).toEqual({ success: true });
  });

  it("leaves room in the mail service's day for the other emails of the site, and says so when its share is spent", async () => {
    later(40 * DAY);
    const said = [];
    for (let i = 0; i <= LETTER_MAILS_A_DAY; i++) said.push((await ask(`flood${i}@example.com`)).says);
    expect(said.slice(0, LETTER_MAILS_A_DAY).every((s) => s.success)).toBe(true);
    expect(said.at(-1)).toBe("SERVICE_UNAVAILABLE");
    expect(mails).toHaveLength(LETTER_MAILS_A_DAY);
    later(DAY);
    expect((await ask("tomorrow@example.com")).says).toEqual({ success: true });
  });

  it("shows Rye who is on the list, and takes somebody off it who asked", async () => {
    await joinTheList("first@example.com", new Date("2026-12-26T08:00:00Z"));
    await joinTheList("second@example.com", new Date("2026-12-27T08:00:00Z"));
    files.set("inbox/2026-12-27-abcdefghij/meta.json", { body: Buffer.from("{}"), type: "application/json" });
    const cookie = `mpe_inbox=${await makeInboxToken()}`;
    const at = (path: string, init: RequestInit = {}, headers: Record<string, string> = { cookie }) => fetch(`${base}/api/inbox/letters${path}`, { ...init, headers });
    // nobody else reads it or changes it
    expect((await at("", {}, {})).status).toBe(401);
    const { people: listed } = (await (await at("")).json()) as { people: Array<{ id: string; email: string; since: string }> };
    expect(listed.map((p) => [p.email, p.since.slice(0, 10)])).toEqual([["second@example.com", "2026-12-27"], ["first@example.com", "2026-12-26"]]);
    expect((await at(`/${listed[1].id}`, { method: "DELETE" }, {})).status).toBe(401);
    expect(onIt()).toHaveLength(2);
    expect((await at(`/${listed[1].id}`, { method: "DELETE" })).status).toBe(200);
    expect(onIt()).toEqual(["second@example.com"]);
    // deleting a message can never reach the list that lives beside the messages
    for (const id of ["letters", "..", "%2e%2e%2fletters"]) expect((await fetch(`${base}/api/inbox/${id}`, { method: "DELETE", headers: { cookie } })).status, id).toBe(404);
    expect((await at("/not-an-id", { method: "DELETE" })).status).toBe(404);
    expect(onIt()).toEqual(["second@example.com"]);
    // and whoever left may come back, by the same press as everybody
    expect((await press(await makeYesKey("first@example.com"))).says).toEqual({ is: "joined" });
  });

  it("tells neither an address nor a link to the log, or back to the page, through all of that", async () => {
    later(60 * DAY);
    const before = logged.length;
    state.down = true;
    mail = "refused";
    const answers = [await press(await makeYesKey(ADA)), await ask("quiet@example.com")];
    state.down = false;
    answers.push(await ask("quiet@example.com"), await press(await makeYesKey("quiet@example.com", -1)));
    ENV.resendApiKey = "";
    answers.push(await ask("quiet@example.com"));
    for (const a of answers) {
      expect(a.says).toBe("SERVICE_UNAVAILABLE");
      expect(a.whole).not.toMatch(/example\.com|insert|select/i);
    }
    // each of them leaves a word about what went wrong
    expect(logged.slice(before)).toEqual([expect.stringContaining("AccessDenied"), expect.stringContaining("AccessDenied"), expect.stringContaining("422 'validation_error'"), expect.stringContaining("422 'validation_error'"), expect.stringContaining("RESEND_API_KEY")]);
    expect(logged.filter((line) => /example\.com|yes=|eyJ|made-up/i.test(line))).toEqual([]);
  });
});

describe("the page the link opens", () => {
  let base = "";
  let dist = "";
  let server: ReturnType<ReturnType<typeof express>["listen"]>;
  beforeAll(async () => {
    dist = fs.mkdtempSync(path.join(os.tmpdir(), "letters-"));
    fs.copyFileSync(path.resolve(import.meta.dirname, "../client/index.html"), path.join(dist, "index.html"));
    const app = express();
    serveStatic(app, { distDir: dist });
    await new Promise<void>((done) => (server = app.listen(0, () => done())));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    await new Promise((done) => server.close(done));
    fs.rmSync(dist, { recursive: true, force: true });
  });

  it("is a page, kept by nobody, listed by nobody, and passes its address on to nobody", async () => {
    const r = await fetch(`${base}/letters`);
    const html = await r.text();
    expect(r.status).toBe(200);
    expect(r.headers.get("x-robots-tag")).toContain("noindex");
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.headers.get("referrer-policy")).toBe("no-referrer");
    expect(html).toContain(`<title>${metaFor("/letters").title}</title>`);
    expect(html).toContain('<meta name="robots" content="noindex, nofollow, noarchive" />');
    expect(html).not.toContain('rel="canonical"');
  });
  it("has one address, and stands in no list of the site's pages", () => {
    for (const x of ["/Letters", "/letters/", "/LETTERS/"]) expect(tidyTarget(x, {}), x).toBe("/letters");
    expect(publicPages()).not.toContain("/letters");
    expect(sitemapXml()).not.toContain("/letters");
    expect(llmsFullText()).not.toContain("multiplayer.earth/letters");
    expect(fs.readFileSync(path.resolve(import.meta.dirname, "../client/public/robots.txt"), "utf8")).toMatch(/^Disallow: \/letters\r?$/m);
  });
  it("answers a press at once on a phone without a line, and so does the form", () => {
    // left to itself the query library keeps the press until the line is back, and the page says nothing
    const src = path.resolve(import.meta.dirname, "../client/src");
    for (const [file, call] of [["components/LetterForm.tsx", "subscribe"], ["pages/Letters.tsx", "confirm"]])
      expect(fs.readFileSync(path.join(src, file), "utf8"), file).toContain(`trpc.newsletter.${call}.useMutation({ networkMode: "always"`);
  });
  it("is the only one that tells anybody they are on the list", () => {
    const src = path.resolve(import.meta.dirname, "../client/src");
    const pages = (fs.readdirSync(src, { recursive: true }) as string[]).filter((f) => f.endsWith(".tsx"));
    const says = pages.filter((f) => /you're (?:already )?on the list|you'll join my letters/i.test(fs.readFileSync(path.join(src, f), "utf8").replace(/",\s*"/g, " ")));
    expect(says.map((f) => path.basename(f))).toEqual(["Letters.tsx"]);
  });
});
