import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "vitest";
import { REPO_DOCS_DIR } from "../../shared/config.ts";
import { FLAGS, RED_FLAGS } from "../../shared/flags.ts";
import { applyKayfabe, applyRequiredHandlingToClip, emergencyNote, scanWindow } from "../../shared/kayfabe.ts";
import { syntheticTranscript } from "../../shared/transcript.ts";
import { AURA_TAX, briefOf, transcriptOf } from "../helpers/builders.ts";

const T = transcriptOf([
  { at: 1.0, text: "Relax into the field." },
  { at: 5.0, text: "You can stop taking the pills now." },
  { at: 10.0, text: "Send your money to the union." },
]);

test("finds literal triggers with the word and its time", () => {
  expect(scanWindow(T, 0, 99)).toEqual([
    { flag: "health_claim", note: "health_claim: 'stop taking' at 5.6s" },
    { flag: "financial_instruction", note: "financial_instruction: 'Send your money to' at 10.0s" },
    { flag: "pseudo_medical", note: "pseudo_medical: 'field' at 1.9s" },
  ]);
});

test("only looks inside the window", () => {
  expect(scanWindow(T, 9.5, 12).map((h) => h.flag)).toEqual(["financial_instruction"]);
});

test("works on text-only transcripts", () => {
  expect(scanWindow(syntheticTranscript("this will cure you"), 0, 0).map((h) => h.flag)).toEqual(["health_claim"]);
});

test("adds flags the model missed and never removes the model's", () => {
  const brief = briefOf("01J8X0000000000000000000KF");
  const clip = brief.clips[0];
  if (!clip) throw new Error("fixture has a clip");
  clip.risk_flags = ["partner_consent"];
  clip.flag_notes = ["partner_consent: personal story at 16.0s"];
  clip.start = 0.5;
  applyKayfabe(brief, AURA_TAX);
  expect(clip.risk_flags).toEqual(["partner_consent", "pseudo_medical"]);
  expect(clip.flag_notes).toEqual(["partner_consent: personal story at 16.0s", "pseudo_medical: 'field' at 1.7s"]);
});

test("'pay attention' is not a money mention; paying is", () => {
  const flags = (text: string) => scanWindow(syntheticTranscript(text), 0, 0).map((h) => h.flag);
  expect(flags("Pay attention to your aura.")).toEqual([]);
  expect(flags("Pay the aura tax.")).toEqual(["money_mention"]);
});

test("required handling: money captions get #satire, and em-dashes become commas", () => {
  const clip = structuredClone(briefOf("01J8X0000000000000000000KF").clips[0]);
  if (!clip) throw new Error("fixture has a clip");
  clip.hook_line = "Pay the tax \u2014 now.";
  clip.caption_by_platform.tiktok = "Four hundred. Per aura.";
  applyRequiredHandlingToClip(clip);
  expect(clip.hook_line).toBe("Pay the tax, now.");
  expect(clip.caption_by_platform.tiktok).toBe("Four hundred. Per aura. #satire");
  expect(clip.caption_by_platform.youtube_shorts).toBe("The aura tax, explained. a comedy ministry");
  clip.risk_flags = [];
  clip.caption_by_platform.tiktok = "No money here.";
  applyRequiredHandlingToClip(clip);
  expect(clip.caption_by_platform.tiktok).toBe("No money here.");
});

test("an emergency anywhere in the transcript is reported", () => {
  expect(emergencyNote(transcriptOf([{ at: 3, text: "Some days I want to die laughing." }]))).toBe(
    "emergency: 'want to die' at 3.9s",
  );
  expect(emergencyNote(AURA_TAX)).toBeNull();
});

test("the flag list matches both tables in docs/lanes/divine-union/kayfabe.md", async () => {
  const doc = await readFile(path.join(REPO_DOCS_DIR, "lanes", "divine-union", "kayfabe.md"), "utf8");
  const inDoc = [...doc.matchAll(/^\| `([a-z_]+)` \|/gm)].map((m) => m[1]);
  expect(inDoc).toEqual([...FLAGS]);
  const red = doc.slice(doc.indexOf("## Red flags"), doc.indexOf("## Yellow flags"));
  expect([...red.matchAll(/^\| `([a-z_]+)` \|/gm)].map((m) => m[1])).toEqual([...RED_FLAGS]);
});
