import { describe, expect, it } from "vitest";
import { gardenFor } from "../shared/gardens";

describe("which garden a page is", () => {
  it("names each painted page's garden by its path", () => {
    expect(gardenFor("/")).toBe("home");
    expect(gardenFor("/roles")).toBe("roles");
    expect(gardenFor("/work-with-me?x=1")).toBe("work-with-me");
    expect(gardenFor("/contact#top")).toBe("contact");
    expect(gardenFor("/inbox/abc123")).toBe("inbox");
    expect(gardenFor("/somewhere-off-the-map")).toBe("lost");
  });
});
