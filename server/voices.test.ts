import { describe, expect, it } from "vitest";
import { cleanVoices } from "./voices";

describe("character voices", () => {
  it("keeps only real characters with a narration under the voices prefix", () => {
    const v = cleanVoices({
      stage: { url: "/storage/multiplayer/voices/stage-abc.webm", mime: "audio/webm", seconds: 22, at: "2026-11-19T00:00:00Z" },
      village: { url: "https://evil.example/x.webm", mime: "audio/webm", seconds: 10, at: "x" },
      nobody: { url: "/storage/multiplayer/voices/nobody.webm", mime: "audio/webm", seconds: 10, at: "x" },
      seeker: { url: "/storage/multiplayer/voices/seeker.webm", mime: "audio/webm" },
    });
    expect(Object.keys(v)).toEqual(["stage"]);
    expect(v.stage.seconds).toBe(22);
  });
  it("survives junk", () => {
    expect(cleanVoices(null)).toEqual({});
    expect(cleanVoices("nope")).toEqual({});
  });
});
