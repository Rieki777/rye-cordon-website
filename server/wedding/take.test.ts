/*
 * R-13: "Use it in my wedding". Which of this browser's designs a shared design
 * can go into, what the button says, what an empty design is offered, and that
 * taking a design copies only its public land and plants: nothing private of
 * the design it came from, and nothing that makes the wedding public.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { privateStrings, publicCopy } from "../../shared/wedding/commons";
import { demoDocs } from "../../shared/wedding/demo";
import type { Shared } from "../../shared/wedding/types";
import { PENDING_KEEP_MS, bareKey, fromSteps, libraryTakeLabel, pendingFor, pendingTake, takeChoices, takeHref, takeLabel, takeOffered, takeVerdict, withoutFrom, type TakeTarget } from "../../client/src/components/wedding/journey/newBody";
import TakeIntoWedding from "../../client/src/components/wedding/journey/TakeIntoWedding";

const t = (id: string, kind: TakeTarget["kind"], title = `Design ${id}`): TakeTarget => ({ id, sid: `s${id}`.padEnd(10, "x"), key: `k${id}`.padEnd(20, "k"), title, kind });
const shared = (): Shared => ({ on: true, id: "abcdefghijkl", title: "A food forest", about: "", by: "", picture: false, at: "2026-12-04T10:00:00.000Z", renewedAt: "2026-12-04T10:00:00.000Z" }) as Shared;

describe("R-13: which wedding a shared design goes into", () => {
  it("chooses from this browser's weddings and Spaces of Love, never a land design, each design once", () => {
    expect(takeChoices([])).toEqual({ state: "none" });
    expect(takeChoices([t("1", "land")])).toEqual({ state: "none" });
    const one = takeChoices([t("1", "land"), t("2", "wedding")]);
    expect(one).toEqual({ state: "one", design: t("2", "wedding") });
    // both seats of one wedding remembered here are still one wedding
    expect(takeChoices([t("2", "wedding"), { ...t("2", "wedding"), sid: "otherseat1" }]).state).toBe("one");
    const many = takeChoices([t("2", "wedding"), t("3", "together"), t("4", "land")]);
    expect(many.state).toBe("many");
    expect(many.state === "many" && many.designs.map((d) => d.id)).toEqual(["2", "3"]);
  });

  it("names the button for what the browser holds, and never says wedding to a couple already together", () => {
    expect(takeLabel("wedding")).toBe("Use it in my wedding");
    expect(takeLabel("together")).toBe("Use it in my Space of Love");
    expect(takeLabel("together")).not.toMatch(/wedding/i);
    expect(libraryTakeLabel([])).toBeNull();
    expect(libraryTakeLabel([t("1", "land")])).toBeNull();
    expect(libraryTakeLabel([t("1", "wedding")])).toBe("Use it in my wedding");
    expect(libraryTakeLabel([t("1", "together"), t("2", "together")])).toBe("Use it in my Space of Love");
    expect(libraryTakeLabel([t("1", "together"), t("2", "wedding")])).toBe("Use it in my wedding or my Space of Love");
  });

  it("goes to the chosen design's own design stage, which offers the shared design only when it is empty", () => {
    expect(takeHref("AbCdEfGhIj", "abcdefghijkl")).toBe("/w/AbCdEfGhIj/design?from=abcdefghijkl");
    expect(takeVerdict({ plan: { items: [] } })).toEqual({ empty: true });
    expect(takeVerdict({ plan: { items: [1, 2, 3] } })).toEqual({ empty: false, things: 3 });
    // the address beats a design waiting in the tab; anything that is not a library id is ignored
    expect(takeOffered("?from=abcdefghijkl", { id: "zzzzzzzzzzzz" })).toBe("abcdefghijkl");
    expect(takeOffered("", { id: "zzzzzzzzzzzz" })).toBe("zzzzzzzzzzzz");
    expect(takeOffered("?from=../../x", { id: null })).toBeNull();
    expect(takeOffered("?from=abc", { id: null })).toBeNull();
    // only `from` leaves the address: anything else it carries stays
    expect(withoutFrom("/w/AbCdEfGhIj/design", "?from=abcdefghijkl&tab=land", "#x")).toBe("/w/AbCdEfGhIj/design?tab=land#x");
    expect(withoutFrom("/w/AbCdEfGhIj/design", "?from=abcdefghijkl", "")).toBe("/w/AbCdEfGhIj/design");
    // the design stage keeps the bare land choice under this name: the two must not drift apart
    expect(bareKey("plan1")).toBe("wr-bare-plan1");
    expect(readFileSync(new URL("../../client/src/components/wedding/plan/DesignStage.tsx", import.meta.url), "utf8")).toContain("const bareKey = (id: string) => `wr-bare-${id}`;");
  });

  it("offers a design waiting in the tab only to a wedding begun after it, and lets it go once taken or too old", () => {
    const now = Date.parse("2026-12-04T12:00:00.000Z");
    const waiting = pendingTake("abcdefghijkl", now);
    // the wedding begun after "Begin a new one from it": offered, and the entry is done
    expect(pendingFor(waiting, "2026-12-04T12:03:00.000Z", now + 5 * 60_000)).toEqual({ id: "abcdefghijkl", keep: false });
    // an older wedding opened later in the same tab: not offered, and the entry waits for the new one
    expect(pendingFor(waiting, "2026-11-20T09:00:00.000Z", now + 60_000)).toEqual({ id: null, keep: true });
    // too old, unreadable, or not a library id: not offered, and let go
    expect(pendingFor(waiting, "2026-12-04T15:00:00.000Z", now + PENDING_KEEP_MS + 1)).toEqual({ id: null, keep: false });
    expect(pendingFor("abcdefghijkl", "2026-12-04T12:03:00.000Z", now)).toEqual({ id: null, keep: false });
    expect(pendingFor(JSON.stringify({ id: "../x", at: now }), "2026-12-04T12:03:00.000Z", now)).toEqual({ id: null, keep: false });
    expect(pendingFor(null, "2026-12-04T12:03:00.000Z", now)).toEqual({ id: null, keep: false });
  });

  it("copies only the shared design's public land and plants: none of the private things of the design it came from", () => {
    const src = demoDocs();
    // a picture and a walk tied to the earth, and the open data about the place: all private to the design shared
    src.plan.land.fit = { v: 1, lat0: 46.0312, lon0: 8.0187, mx: 10, my: 10, k: 1, theta: 0, sepM: 20, at: "2026-12-01T10:00:00.000Z" };
    src.plan.land.facts = { zone: 7 } as never;
    const pub = publicCopy(src, shared());
    const steps = fromSteps(pub);
    // only land and things go onto the wedding: nothing that shares, publishes or opens it
    expect(Array.from(new Set(steps.map((s) => s.step)))).toEqual(["land.set", "items.replace"]);
    const json = JSON.stringify(steps);
    expect(privateStrings(src).length).toBeGreaterThan(5);
    for (const p of privateStrings(src)) expect(json.toLowerCase(), p.text).not.toContain(p.text.toLowerCase());
    for (const gone of ["fit", "facts", "image", "notes", "claims", "households", "lat0", "46.0312", "touchedBy", "childName"]) expect(json, gone).not.toContain(`"${gone}"`);
    expect(json).not.toContain("46.0312");
    // the copy's things begin closed to guests: nothing in a shared design says who brings what
    const items = steps.flatMap((s) => ("items" in s ? s.items : []));
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((i) => i.gift.open === false)).toBe(true);
  });

  it("draws the button on a shared design's page, before this browser's list is read", () => {
    const html = renderToStaticMarkup(h(TakeIntoWedding, { design: publicCopy(demoDocs(), shared()) }));
    expect(html).toContain("Use it in my wedding");
    expect(html).toContain('id="use-in-wedding"');
  });
});
