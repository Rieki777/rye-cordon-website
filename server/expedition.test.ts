import { describe, expect, it } from "vitest";
import { simulate, DAYS, MILES } from "../client/src/components/expedition/TwoExpeditions";

describe("the 60 second expedition", () => {
  it("starts both expeditions at the trailhead", () => {
    const s = simulate(0, []);
    expect(s.a.mile).toBe(0);
    expect(s.b.mile).toBe(0);
    expect(s.beats).toHaveLength(0);
  });

  it("founder makes camp around day 40 while the shared game keeps walking", () => {
    const s = simulate(DAYS, []);
    expect(s.a.camp).not.toBeNull();
    expect(s.a.camp!).toBeGreaterThan(34);
    expect(s.a.camp!).toBeLessThan(46);
    expect(s.a.mile).toBeLessThan(26);
    expect(s.b.mile).toBeGreaterThan(56);
    expect(s.b.mile).toBeLessThanOrEqual(MILES);
    expect(s.beats.at(-1)?.key).toBe("end");
  });

  it("is a pure function of day and events", () => {
    const ev = [{ d: 10, t: "rest" as const }, { d: 20, t: "back" as const }, { d: 30, t: "join" as const }];
    expect(simulate(55.5, ev)).toEqual(simulate(55.5, ev));
  });

  it("when the founder rests, A waits and B keeps walking", () => {
    const before = simulate(10, [{ d: 10, t: "rest" }]);
    const after = simulate(20, [{ d: 10, t: "rest" }]);
    expect(after.resting).toBe(true);
    expect(after.a.mile).toBeCloseTo(before.a.mile, 5);
    expect(after.b.mile).toBeGreaterThan(before.b.mile + 5);
    expect(after.a.fuel).toBeGreaterThan(before.a.fuel);
  });

  it("joining adds you to B only once", () => {
    const s = simulate(40, [{ d: 12, t: "join" }, { d: 20, t: "join" }]);
    const plain = simulate(40, []);
    expect(s.joinedAt).toBe(12);
    expect(s.b.travelers).toBe(plain.b.travelers + 1);
    expect(s.beats.filter((b) => b.key.startsWith("join-"))).toHaveLength(1);
  });

  it("the founder takes a moon off in the rest car unless you already sent them to rest", () => {
    expect(simulate(70, []).resting).toBe(true);
    expect(simulate(70, [{ d: 5, t: "rest" }, { d: 6, t: "back" }]).resting).toBe(false);
  });
});

describe("events at the current day", () => {
  it("show right away while paused", () => {
    const s = simulate(12, [{ d: 12, t: "rest" }, { d: 12, t: "join" }]);
    expect(s.resting).toBe(true);
    expect(s.joinedAt).toBe(12);
    expect(s.b.travelers).toBe(simulate(12, []).b.travelers + 1);
  });
});

describe("questions and knowledge", () => {
  it("questions pile up on the founder in A, while the Game answers B's", () => {
    const s = simulate(DAYS, []);
    expect(s.a.asked - s.a.answered).toBeGreaterThan(8);
    expect(s.b.asked).toBeGreaterThan(s.a.asked);
    expect(s.beats.some((b) => b.key.startsWith("q-"))).toBe(true);
  });

  it("resting the founder grows A's queue", () => {
    const rest = simulate(30, [{ d: 10, t: "rest" }]);
    const plain = simulate(30, []);
    expect(rest.a.asked - rest.a.answered).toBeGreaterThan(plain.a.asked - plain.a.answered);
  });

  it("the Game holds what the village learns as it walks", () => {
    const s = simulate(60, []);
    expect(s.b.held).toBeGreaterThan(s.a.pack);
  });
});
