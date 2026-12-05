/**
 * Where a tap on the map is read (client/src/components/wedding/map/press.ts): where the finger went down, not where a
 * touch screen moved its click. Found by the note check on a phone: Chrome moved a tap's click 11.5 to 14.3 px toward a
 * fence row beside a garden, and the map picked the row.
 */
import { describe, expect, it } from "vitest";
import { CLICK_AFTER_UP_MS, PRESS_KEPT_MS, pressMemory } from "../../client/src/components/wedding/map/press";

function clock() {
  let t = 1000;
  return { now: () => t, wait: (ms: number) => void (t += ms) };
}
const handle = { closest: (sel: string) => (sel === "[data-wr-drag]" ? {} : null) };
const plain = { closest: () => null };

describe("a tap on the map is read where the finger went down", () => {
  it("a press at one point and a click at another means the press's point", () => {
    const c = clock();
    const m = pressMemory(c.now);
    m.down({ clientX: 113, clientY: 277, pointerId: 1, target: plain });
    c.wait(80);
    m.up({ pointerId: 1 });
    c.wait(10);
    expect(m.click({ clientX: 103, clientY: 267 })).toEqual({ x: 113, y: 277 });
  });

  it("a click with no press means the click's own point (the keyboard, a script)", () => {
    const m = pressMemory(clock().now);
    expect(m.click({ clientX: 40, clientY: 50 })).toEqual({ x: 40, y: 50 });
  });

  it("a press is read once: the next click with no press of its own is its own point", () => {
    const c = clock();
    const m = pressMemory(c.now);
    m.down({ clientX: 10, clientY: 10, pointerId: 1 });
    m.up({ pointerId: 1 });
    expect(m.click({ clientX: 20, clientY: 20 })).toEqual({ x: 10, y: 10 });
    expect(m.click({ clientX: 30, clientY: 30 })).toEqual({ x: 30, y: 30 });
  });

  it("a press that ended in a drag of the zoomed map leaves nothing for the next click", () => {
    const c = clock();
    const m = pressMemory(c.now);
    m.down({ clientX: 100, clientY: 100, pointerId: 1 });
    for (let i = 1; i <= 6; i++) m.move({ clientX: 100 + i * 5, clientY: 100, pointerId: 1 }, 2);
    m.up({ pointerId: 1 });
    // the frame swallows the drag's own click; a click that comes next, with no press, is read where it is
    expect(m.click({ clientX: 300, clientY: 200 })).toEqual({ x: 300, y: 200 });
  });

  it("at zoom 1 a small slide is still a tap (the map does not move), read where it went down", () => {
    const c = clock();
    const m = pressMemory(c.now);
    m.down({ clientX: 100, clientY: 100, pointerId: 1 });
    m.move({ clientX: 108, clientY: 100, pointerId: 1 }, 1);
    m.up({ pointerId: 1 });
    expect(m.click({ clientX: 108, clientY: 100 })).toEqual({ x: 100, y: 100 });
  });

  it("zoomed in, a wander inside the slop is a tap; past it, a drag", () => {
    const c = clock();
    const m = pressMemory(c.now);
    m.down({ clientX: 100, clientY: 100, pointerId: 1 });
    m.move({ clientX: 106, clientY: 100, pointerId: 1 }, 2);
    m.up({ pointerId: 1 });
    expect(m.click({ clientX: 106, clientY: 100 })).toEqual({ x: 100, y: 100 });
  });

  it("two fingers are a pinch, never a tap: nothing is kept for a click", () => {
    const c = clock();
    const m = pressMemory(c.now);
    m.down({ clientX: 100, clientY: 100, pointerId: 1 });
    m.down({ clientX: 200, clientY: 200, pointerId: 2 });
    m.up({ pointerId: 2 });
    m.up({ pointerId: 1 });
    expect(m.click({ clientX: 150, clientY: 150 })).toEqual({ x: 150, y: 150 });
    // and once both are up, the next single press is a tap again
    m.down({ clientX: 60, clientY: 60, pointerId: 3 });
    m.up({ pointerId: 3 });
    expect(m.click({ clientX: 70, clientY: 70 })).toEqual({ x: 60, y: 60 });
  });

  it("a press on a handle dragged by hand (data-wr-drag: a corner, the gate, the move grip) is that handle's, not a tap", () => {
    const c = clock();
    const m = pressMemory(c.now);
    m.down({ clientX: 100, clientY: 100, pointerId: 1, target: handle });
    m.up({ pointerId: 1 });
    expect(m.click({ clientX: 120, clientY: 130 })).toEqual({ x: 120, y: 130 });
  });

  it("a cancelled press (the browser took the pointer) leaves nothing", () => {
    const c = clock();
    const m = pressMemory(c.now);
    m.down({ clientX: 100, clientY: 100, pointerId: 1 });
    m.cancel({ pointerId: 1 });
    expect(m.click({ clientX: 120, clientY: 130 })).toEqual({ x: 120, y: 130 });
  });

  it("a press that ended off the map (no end seen here) is kept only a moment, and a new press replaces it", () => {
    const c = clock();
    const m = pressMemory(c.now);
    m.down({ clientX: 100, clientY: 100, pointerId: 1 });
    c.wait(PRESS_KEPT_MS + 1);
    expect(m.click({ clientX: 5, clientY: 6 })).toEqual({ x: 5, y: 6 });
    m.down({ clientX: 100, clientY: 100, pointerId: 1 });
    m.down({ clientX: 40, clientY: 40, pointerId: 4 });
    // pointer 1 never ended here, so the second press counts as a second finger: nothing is read from either
    expect(m.click({ clientX: 41, clientY: 41 })).toEqual({ x: 41, y: 41 });
  });

  it("a finger lifted off the map does not count as still down: the next tap a while later is a tap", () => {
    const c = clock();
    const m = pressMemory(c.now);
    m.down({ clientX: 100, clientY: 100, pointerId: 1 });
    // its end is never seen here
    c.wait(PRESS_KEPT_MS + 500);
    m.down({ clientX: 30, clientY: 40, pointerId: 2 });
    m.up({ pointerId: 2 });
    expect(m.click({ clientX: 44, clientY: 50 })).toEqual({ x: 30, y: 40 });
  });

  it("a click long after its press ended is its own point", () => {
    const c = clock();
    const m = pressMemory(c.now);
    m.down({ clientX: 100, clientY: 100, pointerId: 1 });
    m.up({ pointerId: 1 });
    c.wait(CLICK_AFTER_UP_MS + 1);
    expect(m.click({ clientX: 120, clientY: 130 })).toEqual({ x: 120, y: 130 });
  });
});
