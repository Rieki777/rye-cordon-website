// QA test 26 (2026-11-22): a Redo on a fallback was refused for the fallback's
// own soft rules (the same hook on every platform, a missing first-frame text,
// a near-duplicate). keepInherited keeps those as warnings; new errors still refuse.
import { expect, test } from "vitest";
import { keepInherited } from "../../stations/12-direct/check.ts";
import type { EdlCheck } from "../../shared/edl.ts";

const check = (errors: string[], warnings: string[] = []): EdlCheck =>
  ({ ok: errors.length === 0, errors, warnings, flags: [], rules: "check@1", checked_at: "2026-11-22T00:00:00.000Z" }) as unknown as EdlCheck;

const SAME_HOOK = "C20 youtube_short and tiktok: the same hook h1; each platform gets its own";
const NO_TEXT = "C20 tiktok: it needs on-screen text in its first frames";

test("an error the fallback carried as a warning stays a warning, marked as kept", () => {
  const before = check([], [`${SAME_HOOK} (fallback)`, `${NO_TEXT} (fallback)`]);
  const out = keepInherited(check([SAME_HOOK, NO_TEXT]), before);
  expect(out.ok).toBe(true);
  expect(out.errors).toEqual([]);
  expect(out.warnings).toEqual([`${SAME_HOOK} (kept from the edit before)`, `${NO_TEXT} (kept from the edit before)`]);
});

test("a kept warning carries on to the next Redo", () => {
  const v2 = check([], [`${SAME_HOOK} (kept from the edit before)`]);
  expect(keepInherited(check([SAME_HOOK]), v2).ok).toBe(true);
});

test("a new error still refuses the edit", () => {
  const before = check([], [`${SAME_HOOK} (fallback)`]);
  const out = keepInherited(check([SAME_HOOK, "C06 h1/full: \"morning.\" is on screen 0.40 s; it needs 0.72 s"]), before);
  expect(out.ok).toBe(false);
  expect(out.errors).toEqual(["C06 h1/full: \"morning.\" is on screen 0.40 s; it needs 0.72 s"]);
});

test("an edit with nothing inherited is left as it is", () => {
  const c = check([NO_TEXT]);
  expect(keepInherited(c, check([]))).toBe(c);
});
