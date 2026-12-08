// WP 1.3 review fixes: tier A's chain never raises the level by itself, the
// fallback denoiser tracks the noise, and the deep-filter flag is the one its
// 0.5.6 --help really lists.
import { expect, test } from "vitest";
import { VOICE_PRESETS } from "../../stations/13-enhance/recipes.ts";
import { deepFilterFrom, finishGraph, helpListsFlag, planVoice, voiceChain } from "../../stations/13-enhance/voice.ts";

/** The lines of `deep-filter --help` (0.5.6) that matter, as spike S4 read them. */
const HELP = `Usage: deep-filter [OPTIONS] <FILES>...
  -D, --compensate-delay
          Compensate delay of STFT and model lookahead
  -a, --atten-lim-db <ATTEN_LIM_DB>
          Attenuation limit in dB by mixing the enhanced signal with the noisy signal.
  -o, --output-dir <OUTPUT_DIR>
          [default: out]`;

test("the limiter only limits: auto-level is off", () => {
  expect(voiceChain(VOICE_PRESETS["divine-union"])).toContain("alimiter=limit=-1.5dB:level=disabled");
});

test("the afftdn fallback tracks the noise at the cap", () => {
  const plan = planVoice({ preset: VOICE_PRESETS["divine-union"], noisy: true, musicLikely: false, deepFilter: { bin: null, attenFlag: "--atten-lim-db" } });
  expect(plan).toMatchObject({ denoiser: "afftdn", capDb: 18 });
  expect(finishGraph(plan, true)).toContain("afftdn=nr=18:nf=-40:tn=1");
});

test("the cap flag is --atten-lim-db, matched as a whole option", () => {
  expect(deepFilterFrom({}).attenFlag).toBe("--atten-lim-db");
  expect(helpListsFlag(HELP, "--atten-lim-db")).toBe(true);
  expect(helpListsFlag(HELP, "-a")).toBe(true);
  // The name enhance.md gave from memory is only the start of the real one.
  expect(helpListsFlag(HELP, "--atten-lim")).toBe(false);
  expect(helpListsFlag(HELP, "--output-dir")).toBe(true);
});
