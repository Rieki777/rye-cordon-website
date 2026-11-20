// Red-team M7 (2026-11-19): tell words written to slip past the list. Every
// disguise here is one the red-team's probe found passing.
import { afterEach, expect, test } from "vitest";
import { EXTRA_TELL_CANDIDATES, setExtraTells, tellsIn } from "../../shared/absurdity.ts";
import { hasTell, lintPackageFields } from "../../shared/kayfabe.ts";
import { loadConfig } from "../../shared/config.ts";

afterEach(() => setExtraTells([]));

const caught = (s: string) => [s, tellsIn(s).length > 0];

test("a tell in disguise is still a tell: look-alike letters, full width, zero-width, spaced, leetspeak", () => {
  for (const s of [
    "cоmedy", // Cyrillic o
    "сomedy", // Cyrillic c
    "sαtire", // Greek alpha
    "ｃｏｍｅｄｙ",
    "co​medy",
    "par­ody",
    "c-o-m-e-d-y",
    "c o m e d y",
    "s a t i r e",
    "S.A.T.I.R.E",
    "sat1re",
    "c0medy",
    "p4rody",
    "#c0m3dy",
  ]) {
    expect(caught(s)).toEqual([s, true]);
  }
});

test("the new tells: mockumentary, kayfabe, joke(s), standup, and the Spanish and Italian forms", () => {
  for (const s of ["#mockumentary", "#kayfabe", "#joke", "#jokes", "#standup", "stand-up", "#comedia", "#parodia", "#sátira", "#satira", "#comédie"]) {
    expect(caught(s)).toEqual([s, true]);
  }
});

test("ordinary words still pass", () => {
  for (const s of ["comedown", "jerky", "Satyr", "paroled", "a com edy", "spook", "stand up for your aura", "the joker card", "I am a big fan", "Field Adjacency from $111,111.", "11,111 lifetimes together", "a b"]) {
    expect([s, tellsIn(s)]).toEqual([s, []]);
  }
});

test("#funny, #skit, #sketch and #humor are not tells until Rye adds them to KAYFABE_EXTRA_TELLS", () => {
  expect(EXTRA_TELL_CANDIDATES).toEqual(["funny", "skit", "sketch", "humor"]);
  for (const s of ["#funny", "#skit", "#sketch", "#humor"]) expect([s, tellsIn(s)]).toEqual([s, []]);
  setExtraTells(["funny", "skit"]);
  expect(tellsIn("#funny #skit #sketch")).toEqual(["funny", "skit"]);
  expect(lintPackageFields({ hashtags: "#funny" }).refused).toHaveLength(1);
});

test("KAYFABE_EXTRA_TELLS is a config list, empty by default", () => {
  const base: NodeJS.ProcessEnv = {
    DATABASE_URL: "mysql://root@localhost/du",
    R2_ACCOUNT_ID: "acct",
    R2_ACCESS_KEY_ID: "key",
    R2_SECRET_ACCESS_KEY: "secret",
    DU_TELEGRAM_BOT_TOKEN: "123:abc",
    DU_TELEGRAM_OWNER_CHAT_ID: "987654",
    DEEPGRAM_API_KEY: "dg",
    ANTHROPIC_API_KEY: "sk",
    STORY_BRAIN_MODEL: "model-a",
    STORY_BRAIN_MODEL_LONG: "model-b",
  };
  expect(loadConfig(base).kayfabe.extraTells).toEqual([]);
  setExtraTells([]);
  const c = loadConfig({ ...base, KAYFABE_EXTRA_TELLS: " Funny, #skit ,," });
  expect(c.kayfabe.extraTells).toEqual(["funny", "skit"]);
  expect(tellsIn("so #funny")).toEqual(["funny"]);
});

test("the package lint, hasTell and every quote read the disguised forms", () => {
  const r = lintPackageFields({ hashtags: "#cоmedy #mockumentary #sat1re" }).refused;
  expect(r).toHaveLength(1);
  for (const w of ["comedy", "mockumentary", "satire"]) expect(r[0]).toContain(`"${w}"`);
  expect(hasTell("ｃｏｍｅｄｙ night")).toBe(true);
});
