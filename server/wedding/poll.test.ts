/*
 * The store's polling rules: an answer older than the screen is dropped, a
 * slow answer never holds the next poll back for long, and a change brings
 * the next look sooner while a quiet design keeps its own pace.
 */

import { describe, expect, it } from "vitest";
import { FOLLOW_MS, GIVE_UP_MS, MAX_IN_FLIGHT, isOlder, maySend, nextDelay } from "../../client/src/components/wedding/poll";

const v = (plan: number, circle: number, day: number, after: number, couple?: number) => ({ plan, circle, day, after, ...(couple !== undefined ? { couple } : {}) });

describe("an answer older than the screen", () => {
  it("is dropped when it is behind in any part and ahead in none", () => {
    expect(isOlder(v(3, 2, 31, 0), v(3, 2, 32, 0))).toBe(true);
    expect(isOlder(v(3, 2, 31, 0, 4), v(3, 2, 31, 0, 5))).toBe(true);
  });
  it("is taken when it is the same, newer, or newer in one part", () => {
    expect(isOlder(v(3, 2, 32, 0), v(3, 2, 32, 0))).toBe(false);
    expect(isOlder(v(3, 2, 33, 0), v(3, 2, 32, 0))).toBe(false);
    // the circle moved on while the day was read from an older copy: something in it is new, so it is shown
    expect(isOlder(v(3, 3, 31, 0), v(3, 2, 32, 0))).toBe(false);
  });
  it("is taken when the screen holds nothing yet", () => {
    expect(isOlder(v(1, 1, 1, 1), undefined)).toBe(false);
  });
});

describe("when a poll may go out", () => {
  const tick = 1200;
  it("goes out when nothing is on its way", () => {
    expect(maySend(10_000, [], tick)).toBe(true);
  });
  it("waits a tick for an answer on its way, then goes out without it", () => {
    expect(maySend(10_000, [9_500], tick)).toBe(false);
    expect(maySend(10_000, [8_800], tick)).toBe(true);
    // a reply hung for twelve seconds holds the next poll back for one tick only
    expect(maySend(10_000, [-2_000], tick)).toBe(true);
  });
  it("never has more than two on their way, unless the old ones were given up", () => {
    const two = [8_000, 8_500].slice(0, MAX_IN_FLIGHT);
    expect(maySend(10_000, two, tick)).toBe(false);
    expect(maySend(10_000 + GIVE_UP_MS, two, tick)).toBe(true);
  });
});

describe("how long until the next look", () => {
  it("keeps the screen's own pace while nothing changes, so a quiet design is asked no more often", () => {
    expect(nextDelay(1200, false)).toBe(1200);
    expect(nextDelay(8000, false)).toBe(8000);
  });
  it("looks again soon after a change, since the reader's steps come in runs", () => {
    expect(nextDelay(1200, true)).toBe(FOLLOW_MS);
    expect(nextDelay(8000, true)).toBe(FOLLOW_MS);
    expect(nextDelay(300, true)).toBe(300);
  });
});
