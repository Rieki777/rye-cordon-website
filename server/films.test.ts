import { describe, expect, it } from "vitest";
import { compact } from "../client/src/data/highlights";
import { filmsFrom } from "../client/src/data/zeppelins";

describe("the films on home", () => {
  it("counts only films still in the fleet, whatever the browser kept", () => {
    for (const raw of [null, "", "null", "{}", "7", "{bad", '["ghost"]']) expect(filmsFrom(raw), String(raw)).toEqual([]);
    expect(filmsFrom('["ship","ship","ghost","amora"]')).toEqual(["amora", "ship"]);
  });
  it("never rounds a view count up", () => {
    expect([10056, 3632, 3558, 999].map(compact)).toEqual(["10K", "3.6K", "3.5K", "999"]);
  });
});
