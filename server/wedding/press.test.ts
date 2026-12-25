/**
 * Where a tap on the map is read (client/src/components/wedding/map/press.ts): where the finger went down, not where a
 * touch screen moved its click. Found by the note check on a phone: Chrome moved a tap's click 11.5 to 14.3 px toward a
 * fence row beside a garden, and the map picked the row. The rules of the press memory, then the tap's resolution, which
 * LandMap's two click handlers both go through.
 */
import { describe, expect, it } from "vitest";
import { CLICK_AFTER_UP_MS, CLICK_NEAR_PX, PRESS_KEPT_MS, pressMemory, resolveTap } from "../../client/src/components/wedding/map/press";
import { TAP_SLOP } from "../../client/src/components/wedding/map/MapFrame";

const handle = { closest: (sel: string) => (sel === "[data-wr-drag]" ? {} : null) };
const plain = { closest: () => null };
/** a press: down at (x, y) at time t, by pointer id, a first finger or mouse unless told */
const down = (x: number, y: number, t: number, pointerId = 1, isPrimary = true, target: unknown = plain) => ({ clientX: x, clientY: y, timeStamp: t, pointerId, isPrimary, target });
const click = (x: number, y: number, t: number, detail = 1) => ({ clientX: x, clientY: y, timeStamp: t, detail });

describe("a tap on the map is read where the finger went down", () => {
  it("a press at one point and a click moved 14 px off means the press's point, with the land point taken at the press", () => {
    const m = pressMemory<{ x: number; y: number }>();
    m.down(down(113, 277, 1000), { x: 50, y: 40 });
    m.up({ pointerId: 1, timeStamp: 1080 });
    expect(m.click(click(103, 267, 1090))).toEqual({ x: 113, y: 277, pressed: true, land: { x: 50, y: 40 }, under: null });
  });

  it("review D: the memory keeps what the press went down on, read from its own target at pointerdown", () => {
    const m = pressMemory();
    m.down(down(10, 10, 1000), undefined, "garden");
    m.up({ pointerId: 1, timeStamp: 1050 });
    expect(m.click(click(14, 10, 1060))).toMatchObject({ pressed: true, under: "garden" });
    m.down(down(10, 10, 2000), undefined, null);
    m.forget();
    expect(m.click(click(14, 10, 2010))).toMatchObject({ pressed: false });
  });

  it("a click with no press means the click's own point", () => {
    const m = pressMemory();
    expect(m.click(click(40, 50, 1000))).toEqual({ x: 40, y: 50, pressed: false });
  });

  it("a press is read once: the next click with no press of its own is its own point", () => {
    const m = pressMemory();
    m.down(down(10, 10, 1000));
    m.up({ pointerId: 1, timeStamp: 1050 });
    expect(m.click(click(20, 20, 1060))).toMatchObject({ x: 10, y: 10, pressed: true });
    expect(m.click(click(30, 30, 1070))).toEqual({ x: 30, y: 30, pressed: false });
  });

  it("review 6: a click far from its press (a mouse dragged off onto bare land) is read where it came", () => {
    const m = pressMemory();
    m.down(down(100, 100, 1000));
    m.up({ pointerId: 1, timeStamp: 1200 });
    expect(m.click(click(100 + CLICK_NEAR_PX + 1, 100, 1210))).toEqual({ x: 125, y: 100, pressed: false });
    m.down(down(100, 100, 2000));
    m.up({ pointerId: 1, timeStamp: 2100 });
    expect(m.click(click(300, 100, 2110))).toEqual({ x: 300, y: 100, pressed: false });
  });

  it("a finger that slid 8 px whose click Chrome put near the lift, then moved on a slant, is read where it went down (the e2e slid tap on PR 93)", () => {
    // as measured there: down, lifted 4 px right and 8 down, the click 16.3 right and 20.2 down of the press (26 px off,
    // 17 px from the lift: touch adjustment on a slant)
    const m = pressMemory<{ x: number; y: number }>();
    m.down(down(100, 100, 1000), { x: 124, y: 86.8 });
    m.up({ pointerId: 1, timeStamp: 1400, clientX: 104, clientY: 108 });
    expect(m.click(click(116.3, 120.2, 1410))).toEqual({ x: 100, y: 100, pressed: true, land: { x: 124, y: 86.8 }, under: null });
  });

  it("near the lift is only a slid tap's: a press that travelled further than a tap (a mouse dragged off) is read where its click came", () => {
    const m = pressMemory();
    m.down(down(100, 100, 1000));
    m.up({ pointerId: 1, timeStamp: 1200, clientX: 100 + TAP_SLOP + 15, clientY: 100 });
    expect(m.click(click(100 + TAP_SLOP + 15, 100, 1210))).toEqual({ x: 125, y: 100, pressed: false });
    // a slid tap whose click came far from both the press and the lift is not the press's either
    m.down(down(100, 100, 2000));
    m.up({ pointerId: 1, timeStamp: 2100, clientX: 104, clientY: 108 });
    expect(m.click(click(104 + CLICK_NEAR_PX + 1, 108, 2110))).toMatchObject({ pressed: false });
  });

  it("review 6: a click with detail 0 (the keyboard, a screen reader, a script) is never its press's", () => {
    const m = pressMemory();
    m.down(down(100, 100, 1000));
    m.up({ pointerId: 1, timeStamp: 1050 });
    expect(m.click(click(105, 100, 1060, 0))).toEqual({ x: 105, y: 100, pressed: false });
  });

  it("a small slide is still read where it went down (the map does not move for it)", () => {
    const m = pressMemory();
    m.down(down(100, 100, 1000));
    m.up({ pointerId: 1, timeStamp: 1100 });
    expect(m.click(click(108, 100, 1105))).toMatchObject({ x: 100, y: 100, pressed: true });
  });

  it("two fingers are a pinch, never a tap: nothing is kept for a click; once both are up the next press is a tap", () => {
    const m = pressMemory();
    m.down(down(100, 100, 1000, 1, true));
    m.down(down(200, 200, 1010, 2, false));
    m.up({ pointerId: 2, timeStamp: 1200 });
    m.up({ pointerId: 1, timeStamp: 1210 });
    expect(m.click(click(150, 150, 1220))).toEqual({ x: 150, y: 150, pressed: false });
    m.down(down(60, 60, 3000, 3, true));
    m.up({ pointerId: 3, timeStamp: 3050 });
    expect(m.click(click(70, 70, 3060))).toMatchObject({ x: 60, y: 60, pressed: true });
  });

  it("review 1: a finger whose lift was never heard (the frame took it while it panned) does not make the next tap a second finger", () => {
    const m = pressMemory();
    // the pan: down on the map, its up captured by the frame and never heard here
    m.down(down(100, 100, 1000, 7, true));
    // a new finger, 200 ms later, alone on the screen: Chrome gives it a new id and calls it primary
    m.down(down(30, 40, 1200, 8, true));
    m.up({ pointerId: 8, timeStamp: 1260 });
    expect(m.click(click(44, 50, 1270))).toMatchObject({ x: 30, y: 40, pressed: true });
  });

  it("a second finger that is not primary while another is counted is still a pinch", () => {
    const m = pressMemory();
    m.down(down(100, 100, 1000, 7, true));
    m.down(down(30, 40, 1100, 8, false));
    expect(m.click(click(44, 50, 1150))).toEqual({ x: 44, y: 50, pressed: false });
  });

  it("a press on a handle dragged by hand (data-wr-drag: a corner, the gate, the move grip) is that handle's, not a tap", () => {
    const m = pressMemory();
    m.down(down(100, 100, 1000, 1, true, handle));
    m.up({ pointerId: 1, timeStamp: 1050 });
    expect(m.click(click(105, 110, 1060))).toEqual({ x: 105, y: 110, pressed: false });
  });

  it("a cancelled press (the browser took the pointer for a scroll) leaves nothing", () => {
    const m = pressMemory();
    m.down(down(100, 100, 1000));
    m.cancel({ pointerId: 1 });
    expect(m.click(click(105, 110, 1050))).toEqual({ x: 105, y: 110, pressed: false });
  });

  it("review 7: freshness is measured by the events' own times, so a slow handler between them changes nothing", () => {
    const m = pressMemory();
    m.down(down(100, 100, 1000));
    m.up({ pointerId: 1, timeStamp: 1050 });
    // however late the handler runs, the click's own time says it came 30 ms after the lift
    expect(m.click(click(104, 100, 1080))).toMatchObject({ pressed: true });
    m.down(down(100, 100, 5000));
    m.up({ pointerId: 1, timeStamp: 5050 });
    expect(m.click(click(104, 100, 5050 + CLICK_AFTER_UP_MS + 1))).toMatchObject({ pressed: false });
  });

  it("a press whose lift is never heard is kept only a moment", () => {
    const m = pressMemory();
    m.down(down(100, 100, 1000));
    expect(m.click(click(104, 100, 1000 + PRESS_KEPT_MS + 1))).toMatchObject({ pressed: false });
  });
});

describe("what a tap means (resolveTap, both of LandMap's click handlers)", () => {
  const pickThe = (id: string | null) => () => id;
  it("review 2: a press on bare land is a tap on the land, even when the click was moved onto a thing", () => {
    expect(resolveTap(true, null, "fence-row", true, pickThe(null))).toEqual({ kind: "land" });
  });
  it("a press on a thing means it (the pick among overlaps), wherever the click was sent: onto another thing, or onto the land", () => {
    expect(resolveTap(true, "garden", "fence-row", true, pickThe("garden"))).toEqual({ kind: "thing", id: "garden" });
    expect(resolveTap(true, "garden", null, true, pickThe("tree-in-garden"))).toEqual({ kind: "thing", id: "tree-in-garden" });
    // the pick finding nothing within reach keeps the target under the press
    expect(resolveTap(true, "garden", null, true, pickThe(null))).toEqual({ kind: "thing", id: "garden" });
  });
  it("review 4: a pin under the press opens the pin, and a thing under the press is not lost to a click moved onto a pin", () => {
    expect(resolveTap(true, "pin:note-1", "garden", true, pickThe("garden"))).toEqual({ kind: "pin", id: "pin:note-1" });
    expect(resolveTap(true, "garden", "pin:note-1", true, pickThe("garden"))).toEqual({ kind: "thing", id: "garden" });
  });
  it("review C: a click with no press and detail 0 (element.click(), a screen reader) keeps the element it was sent to, never a pick at its meaningless point", () => {
    expect(resolveTap(false, null, "garden", false, pickThe("a-tree-at-0-0"))).toEqual({ kind: "thing", id: "garden" });
    // a real click with no press of its own (its press was far off) is picked at its own point
    expect(resolveTap(false, null, "garden", true, pickThe("tree-in-garden"))).toEqual({ kind: "thing", id: "tree-in-garden" });
  });
  it("review D: what the press went down on decides, read at the press: a press on a name card (no tap target) is a tap on the land", () => {
    expect(resolveTap(true, null, null, true, pickThe("the-thing-under-the-card"))).toEqual({ kind: "land" });
  });
  it("with no press, the element the click was sent to decides, as before", () => {
    expect(resolveTap(false, null, "garden", true, pickThe("garden"))).toEqual({ kind: "thing", id: "garden" });
    expect(resolveTap(false, null, "pin:note-1", true, pickThe(null))).toEqual({ kind: "pin", id: "pin:note-1" });
    expect(resolveTap(false, null, null, true, pickThe(null))).toEqual({ kind: "land" });
  });
});
