// QA M5: the order card's "Open review room" landed Rye signed out (a bare
// URL, and Telegram's in-app browser has no Safari session). Now the button
// is a one-time sign-in link like /review's; a card left unchanged isn't
// edited just for a fresh link; a spent or expired link still opens the page
// for a browser that is signed in; and the expired-link page names the
// command that sends a new one.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createLoginLink } from "../../app/web/auth.ts";
import { orders } from "../../shared/db/schema.ts";
import { sendOrderCard } from "../../stations/05-review/order-card.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { seedReviewOrder } from "../helpers/review.ts";
import { signIn, startWeb } from "../helpers/web.ts";

let t: TestApp;
let web: Awaited<ReturnType<typeof startWeb>>;
beforeEach(async () => {
  t = await makeTestApp();
  web = await startWeb(t);
});
afterEach(async () => {
  await web.stop();
  await t.cleanup();
});

const local = (link: string) => link.replace("https://studio.test", web.base);
const nextOf = (link: string) => JSON.parse(Buffer.from(new URL(link).searchParams.get("t")!.split(".")[1]!, "base64url").toString("utf8")).next as string;
const auth = () => ({ db: t.db, secret: t.config.studio.sessionSecret!, publicUrl: t.config.studio.publicUrl });

test("the card's Open review room is a one-time sign-in link to the order's room", async () => {
  const { orderId } = await seedReviewOrder(t.db, t.review, [{}]);
  await t.app.drain();
  const button = t.messenger.cards()[0]!.opts.buttons![0]![0] as { text: string; url: string };
  expect(button.text).toBe("Open review room");
  expect(button.url).toMatch(/^https:\/\/studio\.test\/enter\?t=/);
  expect(nextOf(button.url)).toBe(`/review/${orderId}`);
  const first = await fetch(local(button.url), { redirect: "manual" });
  expect([first.status, first.headers.get("location")]).toEqual([303, `/review/${orderId}`]);
  expect((await fetch(local(button.url), { redirect: "manual" })).status).toBe(401);
});

test("a card with nothing new isn't edited just to mint a new link", async () => {
  const { orderId } = await seedReviewOrder(t.db, t.review, [{}]);
  await t.app.drain();
  const edits = t.messenger.edits.length;
  expect(await sendOrderCard(t.app.ctx.deps, orderId)).toBe("unchanged");
  expect(t.messenger.edits.length).toBe(edits);
});

test("a spent link still opens its page in a browser that is signed in", async () => {
  const { orderId } = await seedReviewOrder(t.db, t.review, [{}]);
  const signedIn = await signIn(t, web.base);
  const link = await createLoginLink(auth(), `/review/${orderId}`);
  expect((await fetch(local(link), { redirect: "manual" })).status).toBe(303);
  // The browser that has a session follows a spent link to its page, with no new session.
  const cookie = await signedInCookie(signedIn);
  const again = await fetch(local(link), { redirect: "manual", headers: { cookie } });
  expect([again.status, again.headers.get("location"), again.headers.getSetCookie()]).toEqual([303, `/review/${orderId}`, []]);
});

test("the expired-link page names the command that sends a new one", async () => {
  const { orderId, seq } = await seedReviewOrder(t.db, t.review, [{}]);
  for (const [next, command] of [
    ["/drop?lane=regen-civics", "/drop"],
    ["/review", "/review"],
    [`/review/${orderId}`, `/review ${seq}`],
    [`/order/${seq}`, `/order ${seq}`],
  ] as const) {
    const link = await createLoginLink(auth(), next);
    await fetch(local(link), { redirect: "manual" });
    const res = await fetch(local(link), { redirect: "manual" });
    expect(res.status).toBe(401);
    expect([next, (await res.text()).includes(`Send ${command} in Telegram for a new one.`)]).toEqual([next, true]);
  }
  const [o] = await t.db.select().from(orders).where(eq(orders.id, orderId));
  expect(o?.seq).toBe(seq);
});

test("Copy a link for Safari: a signed-in page gets a fresh one-time link to itself", async () => {
  const { orderId } = await seedReviewOrder(t.db, t.review, [{}]);
  const api = await signIn(t, web.base);
  const res = await api("/api/link", { body: { next: `/review/${orderId}` } });
  expect(res.status).toBe(200);
  const { link } = (await res.json()) as { link: string };
  expect(nextOf(link)).toBe(`/review/${orderId}`);
  expect((await fetch(local(link), { redirect: "manual" })).status).toBe(303);
  expect((await api("/api/link", { body: { next: "https://evil.test" } })).status).toBe(400);
  expect((await api("/api/link", { body: { next: "/review" }, cookies: false })).status).toBe(401);
});

/** The session cookie the signed-in browser sends: read back by asking the API with it. */
async function signedInCookie(api: Awaited<ReturnType<typeof signIn>>): Promise<string> {
  let jar = "";
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    jar = String((init?.headers as Record<string, string> | undefined)?.cookie ?? "");
    return real(url, init);
  }) as typeof fetch;
  try {
    await api("/api/review");
  } finally {
    globalThis.fetch = real;
  }
  return jar;
}
