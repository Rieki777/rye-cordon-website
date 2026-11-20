// What Rye reads about a piece's problems: plain words, never Check codes,
// LUFS, dBTP or "EDL v2". The technical line stays, as the detail behind
// the room's Details toggle.
import { expect, test } from "vitest";
import { plainCheckError, plainNotice, plainQcFlag, plainText } from "../../shared/plain.ts";

test("a Check error reads as what went wrong, with no code", () => {
  expect(plainCheckError('C06 h1/full: "Your aura" is on screen 0.94 s; it needs 1.20 s')).toBe("A caption isn't on screen long enough to read.");
  expect(plainCheckError("C01 s2: the in edge at 3.200 s is inside w4 \"hello\"")).toBe("A cut lands in the middle of a word.");
  expect(plainCheckError("C12 tiktok: 71.0 s is outside the piece's 30 to 45 s")).toBe("It's the wrong length for TikTok.");
  expect(plainCheckError("C99: something new")).toBe("Something new.");
  expect(plainCheckError("no code here")).toBe("No code here.");
});

test("QC flags read as what Rye would hear or see", () => {
  expect(plainQcFlag("integrated loudness -11.2 LUFS, the target is -14 LUFS (within 1 LU)")).toBe("It's too loud.");
  expect(plainQcFlag("integrated loudness -19.0 LUFS, the target is -14 LUFS (within 1 LU)")).toBe("It's too quiet.");
  expect(plainQcFlag("loudness -11.2 LUFS, over -13")).toBe("It's too loud.");
  expect(plainQcFlag("true peak -0.2 dBTP, over -1.0 dBTP")).toBe("The sound clips at its loudest moments.");
  expect(plainQcFlag("Variant: black for 0.50 s at 4.00 s")).toBe("One platform's version: the screen goes black for 0.5 seconds at 0:04.");
  expect(plainQcFlag("1.80 s of dead air at 62.10 s; this lane allows 1.2 s outside its protected pauses")).toBe("1.8 seconds of silence at 1:02.");
  expect(plainQcFlag("the sound is 120 ms late against the picture (at most 45 ms)")).toBe("The sound is out of sync with the picture.");
  expect(plainQcFlag("Variant tiktok-h1 failed to render")).toBe("One platform's version failed to render.");
  for (const flag of ["integrated loudness -11.2 LUFS", "true peak -0.2 dBTP"]) expect(plainQcFlag(flag)).not.toMatch(/LUFS|dBTP/);
});

test("a notice keeps its technical words as the detail", () => {
  expect(plainNotice("This edit failed Check, so it wasn't rendered: C06 h1/full: on screen 0.94 s; C04 tiktok: 3.10 cuts a second, over 2")).toEqual({
    text: "The edit didn't pass its checks: a caption isn't on screen long enough to read; the cuts come too fast.",
    detail: "This edit failed Check, so it wasn't rendered: C06 h1/full: on screen 0.94 s; C04 tiktok: 3.10 cuts a second, over 2",
  });
  // One Check error can hold a "; " of its own: it stays one error.
  expect(plainNotice('This edit failed Check, so it wasn\'t rendered: C06 h1/full: "Seeds in" is on screen 0.94 s; it needs 1.20 s').text).toBe(
    "The edit didn't pass its checks: a caption isn't on screen long enough to read.",
  );
  expect(plainNotice("EDL v2 can't be read").text).toBe("The edit for version 2 can't be read.");
  expect(plainNotice("Not rendered yet").text).toBe("There's no video yet.");
  expect(plainNotice("The master failed to render: ffmpeg exited 1").text).toBe("The video failed to render.");
});

test("free text loses its codes and units", () => {
  expect(plainText("Check failed twice: C07: captions fade in 4 frames early; C11 s2: w9 is not a word")).toBe(
    "Check failed twice: captions show up before the words are said; the edit points at words that aren't in the footage.",
  );
  expect(plainText("EDL v3 failed")).not.toMatch(/EDL/);
});
