import { describe, expect, test } from "vitest";
import { modelClipJsonSchema, modelOutputJsonSchema, validateBrief, type Brief, type ValidationContext } from "../../shared/contract.ts";
import { AURA_TAX, briefOf } from "../helpers/builders.ts";

const SOURCE = "01J8X0000000000000000000AA";
const ctx: ValidationContext = {
  enabledPlatforms: ["youtube_shorts", "tiktok", "instagram"],
  realOffersAvailable: false,
  transcript: AURA_TAX,
};

function errorsFor(mutate: (b: Brief) => void, context = ctx): string[] {
  const brief = structuredClone(briefOf(SOURCE));
  mutate(brief);
  const v = validateBrief(brief, context);
  return v.ok ? [] : v.errors;
}

test("a well-formed brief passes", () => {
  expect(validateBrief(briefOf(SOURCE), ctx).ok).toBe(true);
});

test("shape errors name the path", () => {
  const v = validateBrief({ ...briefOf(SOURCE), schema_version: 2 }, ctx);
  expect(v.ok).toBe(false);
  expect(!v.ok && v.errors[0]).toMatch(/^schema_version:/);
});

describe("rules docs/contract.md states in prose", () => {
  const clip0 = (b: Brief) => b.clips[0] as Brief["clips"][number];

  test("exactly 3 title options", () => {
    expect(errorsFor((b) => void clip0(b).title_options.pop())).toContain("clips[0]: title_options must have exactly 3 entries");
  });
  test("hook_line is at most 10 words", () => {
    expect(errorsFor((b) => void (clip0(b).hook_line = "one two three four five six seven eight nine ten eleven"))).toContain(
      "clips[0]: hook_line is 11 words; the maximum is 10",
    );
  });
  test("shorts are 5 to 90 seconds", () => {
    expect(errorsFor((b) => void (clip0(b).end = 14.5))).toContain("clips[0]: clip is 2.1s; shorts must be 5 to 90 seconds");
  });
  test("a clip cannot run past the recording", () => {
    expect(errorsFor((b) => void (clip0(b).end = 99))).toContain("clips[0]: end 99 is past the end of the recording (30s)");
  });
  test("platforms must be enabled and captioned", () => {
    expect(errorsFor((b) => void clip0(b).platforms.push("x"))).toEqual(["clips[0]: platform x is not enabled", "clips[0]: no caption for x"]);
  });
  test("every flag needs a note", () => {
    expect(errorsFor((b) => void (clip0(b).flag_notes = []))).toContain("clips[0]: flag money_mention has no note in flag_notes");
  });
  test("real_offer needs a real offer", () => {
    expect(errorsFor((b) => void (clip0(b).cta = "real_offer"))).toContain(
      "clips[0]: cta real_offer, but docs/real-offers.md has no real offers yet",
    );
    expect(errorsFor((b) => void (clip0(b).cta = "real_offer"), { ...ctx, realOffersAvailable: true })).toEqual([]);
  });
  test("timestamps must sit near real words", () => {
    expect(errorsFor((b) => void (clip0(b).start = 7.5))).toContain("clips[0]: start 7.5 is not near any word");
  });
  test("text-only uploads have no gold, clips, or long-form", () => {
    const errors = errorsFor((b) => void (b.duration_sec = 0), { ...ctx, transcript: undefined });
    expect(errors).toEqual(
      expect.arrayContaining(["text-only upload: gold must be empty", "text-only upload: clips must be empty"]),
    );
  });
  test("money_mention captions carry #satire or the bio tell", () => {
    expect(errorsFor((b) => void (clip0(b).caption_by_platform.tiktok = "Four hundred. Per aura."))).toContain(
      'clips[0]: money_mention, so the tiktok caption needs #satire or "a comedy ministry"',
    );
  });
  test("no em-dashes", () => {
    expect(errorsFor((b) => void (clip0(b).hook_line = "There is a tax \u2014 on your aura."))).toContain(
      "clips[0]: no em-dashes in hooks, titles, or captions",
    );
  });
  test("no em-dashes in the long-form either", () => {
    const longform = { worth_it: true, target_length_sec: 480, title_options: ["A", "B", "C"], description: "The tax \u2014 explained.", thumbnail_concepts: [], edit_notes: "", risk_flags: [], flag_notes: [] };
    expect(errorsFor((b) => void (b.longform = longform))).toContain("longform: no em-dashes in titles or the description");
  });
  test("clip ids belong to the brief", () => {
    expect(errorsFor((b) => void (clip0(b).clip_id = "someone-else-c01"))).toContain("clips[0]: clip_id must start with the source_id");
  });
});

test("the model-facing JSON schema comes from the same zod schema, in plain keywords", () => {
  const schema = modelOutputJsonSchema() as { type: string; required: string[] };
  expect(schema.type).toBe("object");
  expect(schema.required).toEqual(["arcs_touched", "gold", "clips", "longform", "canon_updates", "shoot_gaps"]);
  const text = JSON.stringify(schema);
  for (const keyword of ["$schema", "minimum", "maximum"]) expect(text).not.toContain(`"${keyword}"`);
  expect(JSON.stringify(modelClipJsonSchema())).toContain('"hook_mode"');
});
