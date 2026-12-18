// QA M10: the drop page leads with the lane it will use. On Rye's first
// order it opens on DEFAULT_LANE but waits for him to tap a lane before
// Send; the session says whether this is that first order.
import { afterEach, beforeEach, expect, test } from "vitest";
import { orders } from "../../shared/db/schema.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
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

test("the first order opens on DEFAULT_LANE and is marked first; after one is sent, it isn't", async () => {
  const api = await signIn(t, web.base);
  const first = (await (await api("/api/session")).json()) as { lastLane: string; firstOrder: boolean };
  expect(first).toMatchObject({ lastLane: t.config.defaultLane, firstOrder: true });
  // A draft alone doesn't count: nothing was sent.
  await t.db.insert(orders).values({ id: "01J8X0000000000000000DRAFT", lane: "regen-civics", status: "draft", toggles: { shorts: true, longform: false, rush: false }, createdBy: "rye" });
  expect(((await (await api("/api/session")).json()) as { firstOrder: boolean }).firstOrder).toBe(true);
  await t.db.insert(orders).values({ id: "01J8X000000000000000000SNT", lane: "regen-civics", status: "submitted", submittedAt: new Date(), toggles: { shorts: true, longform: false, rush: false }, createdBy: "rye" });
  const later = (await (await api("/api/session")).json()) as { lastLane: string; firstOrder: boolean };
  expect(later.firstOrder).toBe(false);
});

// Rye, 2026-11-21: Regen Civics first, then Divine Union. The Rye lane folded into Regen Civics on 2026-11-22.
test("the drop page lists Regen Civics first, then Divine Union", async () => {
  const { dropOrder } = await import("../../app/web/drop.ts");
  const { LANES } = await import("../../shared/lanes.ts");
  expect(dropOrder(LANES).map((l) => l.id)).toEqual(["regen-civics", "divine-union"]);
});
