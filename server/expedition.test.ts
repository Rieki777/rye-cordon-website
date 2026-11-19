import { describe, expect, it } from "vitest";
import { simulate, toggleRest, aStatusOf, convoy, DAYS, MILES, SETUP_DAYS, FIRST_JOIN_DAY, type Ev } from "../client/src/components/expedition/TwoExpeditions";

describe("the 60 second expedition", () => {
  it("starts both expeditions at the trailhead, with B sitting down to set up its Game", () => {
    const s = simulate(0, []);
    expect(s.a.mile).toBe(0);
    expect(s.b.mile).toBe(0);
    expect(s.setup).toBe(true);
    expect(s.beats.map((b) => b.key)).toEqual(["b-setup"]);
  });

  it("A starts fast while B sets up, then B catches A around halfway and passes", () => {
    const early = simulate(10, []);
    expect(early.a.mile).toBeGreaterThan(9);
    expect(early.b.mile).toBe(0);
    const s = simulate(DAYS, []);
    expect(s.passedAt).not.toBeNull();
    expect(s.passedAt!).toBeGreaterThan(38);
    expect(s.passedAt!).toBeLessThan(56);
    expect(s.a.camp).not.toBeNull();
    expect(s.a.camp!).toBeGreaterThan(s.passedAt!);
    expect(s.a.mile).toBeGreaterThan(26);
    expect(s.a.mile).toBeLessThan(40);
    expect(s.b.mile).toBeGreaterThan(56);
    expect(s.b.mile).toBeLessThanOrEqual(MILES);
    expect(s.beats.at(-1)?.key).toBe("end");
  });

  it("is a pure function of day and events", () => {
    const ev = [{ d: 10, t: "rest" as const }, { d: 20, t: "back" as const }, { d: 30, t: "join" as const }];
    expect(simulate(55.5, ev)).toEqual(simulate(55.5, ev));
  });

  it("when the founder rests, A waits and B keeps walking", () => {
    const before = simulate(25, [{ d: 25, t: "rest" }]);
    const after = simulate(35, [{ d: 25, t: "rest" }]);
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

describe("the trail log and the end card", () => {
  it("names what in the Game answers each question, once", () => {
    const s = simulate(DAYS, []);
    const qs = s.beats.filter((b) => b.key.startsWith("q-"));
    expect(qs.length).toBeGreaterThan(3);
    for (const q of qs) {
      expect(q.text).toMatch(/In B, the Game already answers it: [a-z ]+\.$/);
      expect(q.text).not.toMatch(/in the Game in the Game/);
    }
  });

  it("B passes A around day 50 and remembers where", () => {
    const s = simulate(DAYS, []);
    expect(s.passedAt!).toBeGreaterThan(44);
    expect(s.passedAt!).toBeLessThan(54);
    expect(s.passedMile!).toBeGreaterThan(28);
    expect(s.passedMile!).toBeLessThan(40);
    expect(s.beats.filter((b) => b.key === "b-pass")).toHaveLength(1);
  });

  it("counts the founder's rest days from the auto rest and from your own presses", () => {
    expect(simulate(DAYS, []).restDays).toBeCloseTo(DAYS - 58, 5);
    expect(simulate(DAYS, [{ d: 10, t: "rest" }, { d: 20, t: "back" }]).restDays).toBeCloseTo(10, 5);
  });

  it("A's status reads camped, stopped or walking", () => {
    expect(aStatusOf(simulate(DAYS, []))).toMatch(/^camped day \d+$/);
    expect(aStatusOf(simulate(30, [{ d: 25, t: "rest" }]))).toBe("stopped, waiting for the founder");
    expect(aStatusOf(simulate(20, []))).toBe("walking");
  });

  it("says so when A never left the trailhead", () => {
    const s = simulate(DAYS, [{ d: 0, t: "rest" }]);
    expect(s.a.mile).toBeLessThan(1);
    expect(s.beats.at(-1)?.text).toMatch(/A never left the trailhead/);
    expect(simulate(DAYS, []).beats.at(-1)?.text).toMatch(/A is camped at mile \d+/);
  });

  it("the first traveler sits down to help during setup", () => {
    expect(FIRST_JOIN_DAY).toBeLessThan(SETUP_DAYS);
    expect(simulate(FIRST_JOIN_DAY - 1, []).joiners).toHaveLength(0);
    const s = simulate(FIRST_JOIN_DAY + 0.5, []);
    expect(s.joiners).toHaveLength(1);
    expect(s.b.mile).toBe(0);
    expect(s.beats.find((b) => b.key === "b-join-0")?.d).toBe(FIRST_JOIN_DAY);
  });
});

describe("spamming rest", () => {
  it("a rest and a back on the same day cancel out", () => {
    let ev: Ev[] = [];
    ev = toggleRest(ev, 20.2, false);
    expect(ev).toEqual([{ d: 20.2, t: "rest" }]);
    ev = toggleRest(ev, 20.6, true);
    expect(ev).toEqual([]);
    ev = toggleRest(ev, 20.7, false);
    ev = toggleRest(ev, 22, true);
    expect(ev.map((e) => e.t)).toEqual(["rest", "back"]);
  });

  it("log keys never repeat, even for presses on the same day", () => {
    const ev: Ev[] = [];
    for (let i = 0; i < 6; i++) ev.push({ d: 20, t: i % 2 ? "back" : "rest" });
    const s = simulate(40, ev);
    const keys = s.beats.map((b) => b.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("the convoy", () => {
  it("always draws the Game cart and the rest car on the map", () => {
    for (const narrow of [false, true]) {
      for (let n = 2; n <= 8; n++) {
        for (let m = 0; m <= MILES; m += 0.5) {
          const c = convoy(m, n, narrow);
          expect(c.carX - 34).toBeGreaterThanOrEqual(20);
          expect(c.cartX + 44).toBeLessThanOrEqual(1100);
          expect(c.cartX - c.carX).toBe(102);
        }
      }
    }
  });

  it("rolls behind the walkers once there is room", () => {
    const c = convoy(40, 4);
    expect(c.cartX).toBeLessThan(c.lead - 3 * c.gap);
  });
});
