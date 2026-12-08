// Upgrades v2 item 9: the YouTube video id from a post's link, in every form
// Rye pastes (Shorts, watch, youtu.be), and nothing from a link that isn't one.
import { describe, expect, test } from "vitest";
import { youtubeVideoId } from "../../stations/08-analytics/video-id.ts";

describe("youtubeVideoId", () => {
  test.each([
    ["https://www.youtube.com/shorts/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://youtube.com/shorts/dQw4w9WgXcQ?si=abc123", "dQw4w9WgXcQ"],
    ["https://m.youtube.com/shorts/dQw4w9WgXcQ/", "dQw4w9WgXcQ"],
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://www.youtube.com/watch?feature=share&v=a-B_c1D2e3F&t=42s", "a-B_c1D2e3F"],
    ["https://m.youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://youtu.be/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://youtu.be/dQw4w9WgXcQ?si=xyz&t=3", "dQw4w9WgXcQ"],
    ["https://www.youtube.com/live/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["youtu.be/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
  ])("%s", (url, id) => {
    expect(youtubeVideoId(url)).toBe(id);
  });

  test.each([
    ["a channel, not a video", "https://www.youtube.com/@regencivics"],
    ["watch with no id", "https://www.youtube.com/watch?list=PL123"],
    ["an id that's too short", "https://youtu.be/abc"],
    ["an id that's too long", "https://www.youtube.com/shorts/dQw4w9WgXcQQ"],
    ["another site", "https://www.tiktok.com/@regencivics/video/7311"],
    ["a look-alike host", "https://notyoutube.com/watch?v=dQw4w9WgXcQ"],
    ["not a link", "skip"],
    ["nothing", ""],
  ])("%s is null", (_why, url) => {
    expect(youtubeVideoId(url)).toBeNull();
  });

  test("null in, null out", () => {
    expect(youtubeVideoId(null)).toBeNull();
  });
});
