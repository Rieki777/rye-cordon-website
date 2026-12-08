import { describe, expect, test } from "vitest";
import {
  Brief,
  DEFAULT_EDIT,
  modelClipJsonSchema,
  modelOutputJsonSchema,
  upgradeBrief,
  validateBrief,
  type Render,
  type Segment,
  type ValidationContext,
} from "../../shared/contract.ts";
import { AURA_TAX, briefOf, longformOf, v1BriefOf } from "../helpers/builders.ts";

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

const clip0 = (b: Brief) => b.clips[0] as Brief["clips"][number];

test("a well-formed brief passes", () => {
  expect(validateBrief(briefOf(SOURCE), ctx).ok).toBe(true);
});

test("shape errors name the path", () => {
  const v = validateBrief({ ...briefOf(SOURCE), schema_version: 3 }, ctx);
  expect(v.ok).toBe(false);
  expect(!v.ok && v.errors[0]).toMatch(/^schema_version:/);
});

describe("rules docs/contract.md states in prose", () => {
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
      "clips[0]: cta real_offer, but docs/lanes/divine-union/real-offers.md has no real offers yet",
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
  // Rye, 2026-11-17: the absurdity is the tell, so no caption needs #satire.
  test("a money_mention caption without #satire passes", () => {
    expect(clip0(briefOf(SOURCE)).risk_flags).toContain("money_mention");
    expect(errorsFor((b) => void (clip0(b).caption_by_platform.tiktok = "Four hundred. Per aura."))).toEqual([]);
  });
  test("price_too_plausible is a flag like any other: it needs a note and never fails the brief", () => {
    const flagged = (b: Brief) => void (clip0(b).risk_flags.push("price_too_plausible"), (clip0(b).caption_by_platform.tiktok = "Now $40."));
    expect(errorsFor(flagged)).toEqual(["clips[0]: flag price_too_plausible has no note in flag_notes"]);
    expect(
      errorsFor((b) => void (flagged(b), clip0(b).flag_notes.push("price_too_plausible: '$40' in the tiktok caption, under the $11,111 floor"))),
    ).toEqual([]);
  });
  test("old briefs still validate: a v1 brief, and captions that carry #satire or the old bio line", () => {
    expect(validateBrief(v1BriefOf(SOURCE), ctx).ok).toBe(true);
    const old = (b: Brief) =>
      void Object.assign(clip0(b).caption_by_platform, {
        youtube_shorts: "The aura tax, explained. a comedy ministry",
        tiktok: "You have been avoiding this video for four lifetimes. #satire",
      });
    expect(errorsFor(old)).toEqual([]);
  });
  test("no em-dashes", () => {
    expect(errorsFor((b) => void (clip0(b).hook_line = "There is a tax \u2014 on your aura."))).toContain(
      "clips[0]: no em-dashes in hooks, titles, or captions",
    );
  });
  test("no em-dashes in the long-form either", () => {
    const longform = { worth_it: true, target_length_sec: 480, title_options: ["A", "B", "C"], description: "The tax \u2014 explained.", thumbnail_concepts: [], edit_notes: "", risk_flags: [], flag_notes: [], segments: [], approve_odds: 0.5 };
    expect(errorsFor((b) => void (b.longform = longform))).toContain("longform: no em-dashes in titles or the description");
  });
  test("approve_odds lie between 0 and 1, on every clip and on the long-form", () => {
    expect(errorsFor((b) => void (clip0(b).approve_odds = 0))).toEqual([]);
    expect(errorsFor((b) => void (clip0(b).approve_odds = 1))).toEqual([]);
    expect(errorsFor((b) => void (clip0(b).approve_odds = 1.2))).toEqual(["clips[0]: approve_odds must be between 0 and 1"]);
    expect(errorsFor((b) => void (clip0(b).approve_odds = -0.1))).toEqual(["clips[0]: approve_odds must be between 0 and 1"]);
    expect(errorsFor((b) => void (b.longform = longformOf({ approve_odds: 2 })))).toEqual(["longform: approve_odds must be between 0 and 1"]);
  });
  test("clip ids belong to the brief", () => {
    expect(errorsFor((b) => void (clip0(b).clip_id = "someone-else-c01"))).toContain("clips[0]: clip_id must start with the source_id");
  });
  test("keep_pauses lie inside the clip, each starting before it ends", () => {
    expect(errorsFor((b) => void (clip0(b).edit.keep_pauses = [{ start: 16.9, end: 18.4 }, { start: 20.5, end: 22.0 }]))).toEqual([]);
    expect(errorsFor((b) => void (clip0(b).edit.keep_pauses = [{ start: 25, end: 26 }]))).toContain(
      "clips[0]: keep_pauses[0] 25 to 26 is outside the clip (12.4 to 21.15)",
    );
    expect(errorsFor((b) => void (clip0(b).edit.keep_pauses = [{ start: 18.4, end: 16.9 }]))).toContain(
      "clips[0]: keep_pauses[0]: start must be before end",
    );
  });
});

describe("long-form segments", () => {
  const withSegments = (segments: Segment[]) => (b: Brief) => void (b.longform = longformOf({ segments }));

  test("kept ranges in order, inside the recording, on words", () => {
    expect(errorsFor(withSegments([{ start: 0.5, end: 1.95 }, { start: 12.4, end: 28.95 }]))).toEqual([]);
  });
  test("out of order or overlapping fails", () => {
    expect(errorsFor(withSegments([{ start: 12.4, end: 28.95 }, { start: 0.5, end: 1.95 }]))).toContain(
      "longform.segments[1]: starts before segments[0]; segments go in playback order",
    );
    expect(errorsFor(withSegments([{ start: 0.5, end: 17.35 }, { start: 12.4, end: 28.95 }]))).toContain(
      "longform.segments[1]: overlaps segments[0]",
    );
  });
  test("each segment starts before it ends and stays inside the recording", () => {
    expect(errorsFor(withSegments([{ start: 20.0, end: 12.4 }]))).toContain("longform.segments[0]: start must be >= 0 and before end");
    expect(errorsFor(withSegments([{ start: 12.4, end: 99 }]))).toContain(
      "longform.segments[0]: end 99 is past the end of the recording (30s)",
    );
  });
  test("segments start and end near a word", () => {
    expect(errorsFor(withSegments([{ start: 7.5, end: 28.95 }]))).toContain("longform.segments[0]: start 7.5 is not near any word");
  });
  test("a worthwhile long-form needs segments only when the story brain asks for them", () => {
    const strict = { ...ctx, requireLongformSegments: true };
    expect(errorsFor(withSegments([]))).toEqual([]);
    expect(errorsFor(withSegments([]), strict)).toEqual(["longform: worth_it is true, so segments must list the ranges to keep"]);
    expect(errorsFor((b) => void (b.longform = longformOf({ worth_it: false, segments: [] })), strict)).toEqual([]);
  });
});

describe("v1 briefs", () => {
  test("a stored v1 brief parses as v2, with default edits, no segments, and even approve_odds", () => {
    const v1 = v1BriefOf(SOURCE, { longform: longformOf() });
    const brief = Brief.parse(v1);
    expect(brief.schema_version).toBe(2);
    expect(brief.clips.map((c) => c.edit)).toEqual([DEFAULT_EDIT]);
    expect(brief.longform?.segments).toEqual([]);
    expect([brief.clips[0]?.approve_odds, brief.longform?.approve_odds]).toEqual([0.5, 0.5]);
    expect(validateBrief(v1, ctx).ok).toBe(true);
  });
  test("a v1 clip or long-form with approve_odds set to null gets even odds too", () => {
    const v1 = v1BriefOf(SOURCE, { longform: longformOf() }) as { clips: Record<string, unknown>[]; longform: Record<string, unknown> };
    const brief = Brief.parse({ ...v1, clips: v1.clips.map((c) => ({ ...c, approve_odds: null })), longform: { ...v1.longform, approve_odds: null } });
    expect([brief.clips[0]?.approve_odds, brief.longform?.approve_odds]).toEqual([0.5, 0.5]);
  });
  test("the upgrade copies the default edit and leaves its input alone", () => {
    const v1 = v1BriefOf(SOURCE);
    const upgraded = upgradeBrief(v1) as { clips: Brief["clips"] };
    expect(upgraded.clips[0]?.edit.keep_pauses).not.toBe(DEFAULT_EDIT.keep_pauses);
    expect(v1.schema_version).toBe(1);
  });
  test("only v1 is upgraded: a v2 clip without an edit fails", () => {
    const { edit: _edit, ...clip } = clip0(briefOf(SOURCE));
    const v = validateBrief({ ...briefOf(SOURCE), clips: [clip] }, ctx);
    expect(!v.ok && v.errors[0]).toMatch(/^clips\.0\.edit:/);
  });
  test("only v1 is upgraded: a v2 clip or long-form without approve_odds fails", () => {
    const { approve_odds: _odds, ...clip } = clip0(briefOf(SOURCE));
    const v = validateBrief({ ...briefOf(SOURCE), clips: [clip] }, ctx);
    expect(!v.ok && v.errors[0]).toMatch(/^clips\.0\.approve_odds:/);
    const { approve_odds: _lfOdds, ...longform } = longformOf();
    const lf = validateBrief({ ...briefOf(SOURCE), longform }, ctx);
    expect(!lf.ok && lf.errors[0]).toMatch(/^longform\.approve_odds:/);
  });
});

describe("renders", () => {
  const RENDER: Render = {
    path: `cuts/${SOURCE}/${SOURCE}-c01-r0.mp4`,
    duration_sec: 17.2,
    width: 1080,
    height: 1920,
    bytes: 4412311,
    rendered_at: "2026-09-28T20:11:02Z",
  };

  test("a render on a clip and on the long-form parses", () => {
    const brief = briefOf(SOURCE);
    const longform = longformOf({ render: { ...RENDER, path: `cuts/${SOURCE}/${SOURCE}-longform-r0.mp4`, srt_path: `cuts/${SOURCE}/${SOURCE}-longform-r0.srt` } });
    const v = validateBrief({ ...brief, clips: [{ ...clip0(brief), render: RENDER }], longform }, ctx);
    expect(v.ok && v.brief.clips[0]?.render).toEqual(RENDER);
    expect(v.ok && v.brief.longform?.render?.srt_path).toBe(`cuts/${SOURCE}/${SOURCE}-longform-r0.srt`);
  });
  test("a render needs a path and a real size", () => {
    expect(errorsFor((b) => void (clip0(b).render = { ...RENDER, path: "", width: 0 }))).toEqual([
      expect.stringMatching(/^clips\.0\.render\.path:/),
      expect.stringMatching(/^clips\.0\.render\.width:/),
    ]);
    expect(errorsFor((b) => void (b.longform = longformOf({ render: { ...RENDER, srt_path: "" } })))).toEqual([
      expect.stringMatching(/^longform\.render\.srt_path:/),
    ]);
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

test("the model writes each clip's edit and the long-form's segments, never a render", () => {
  type ObjectSchema = { required: string[] };
  const out = modelOutputJsonSchema() as { properties: { clips: { items: ObjectSchema }; longform: { anyOf: ObjectSchema[] } } };
  expect(out.properties.clips.items.required).toContain("edit");
  expect(out.properties.longform.anyOf[0]?.required).toContain("segments");
  expect((modelClipJsonSchema() as ObjectSchema).required).toContain("edit");
  for (const schema of [modelOutputJsonSchema(), modelClipJsonSchema()]) expect(JSON.stringify(schema)).not.toContain('"render"');
});

test("the model sets approve_odds on every clip, the long-form, and a Redo's clip", () => {
  type ObjectSchema = { required: string[]; properties: Record<string, unknown> };
  const out = modelOutputJsonSchema() as { properties: { clips: { items: ObjectSchema }; longform: { anyOf: ObjectSchema[] } } };
  const redo = modelClipJsonSchema() as ObjectSchema;
  for (const schema of [out.properties.clips.items, out.properties.longform.anyOf[0], redo]) {
    expect(schema?.required).toContain("approve_odds");
    expect(schema?.properties.approve_odds).toEqual({ type: "number" });
  }
});

describe("lanes", () => {
  /** The aura-tax brief moved to Regen Civics, its gold moment with no laugh type. */
  const civics = (b: Brief) => {
    b.lane = "regen-civics";
    for (const g of b.gold) delete g.laugh_type;
  };

  test("a brief from before lanes is Divine Union's, with no series", () => {
    const { lane: _lane, series: _series, ...old } = briefOf(SOURCE);
    const brief = Brief.parse(old);
    expect([brief.lane, brief.series]).toEqual(["divine-union", null]);
    expect(validateBrief(old, ctx).ok).toBe(true);
    const { lane: _v1Lane, series: _v1Series, ...v1 } = v1BriefOf(SOURCE);
    expect(Brief.parse(v1).lane).toBe("divine-union");
  });
  test("a brief names a known lane, and may carry a series", () => {
    expect(errorsFor((b) => void Object.assign(b, { lane: "amora" }))).toEqual([expect.stringMatching(/^lane:/)]);
    expect(errorsFor((b) => void Object.assign(b, { lane: "regen-civics", series: "ReGen Ship" }))).toEqual([]);
  });
  test("laugh types are required only in Divine Union", () => {
    expect(errorsFor((b) => void delete (b.gold[0] as { laugh_type?: string }).laugh_type)).toEqual([
      "gold[0]: laugh_type is required in the Divine Union lane",
    ]);
    expect(errorsFor(civics)).toEqual([]);
  });
  test("a sincere lane's money mention needs no #satire either", () => {
    expect(errorsFor((b) => void (civics(b), (clip0(b).caption_by_platform.tiktok = "Four hundred. Per aura.")))).toEqual([]);
  });
  test("real_offer checks the lane's own real-offers.md", () => {
    expect(errorsFor((b) => void (civics(b), (clip0(b).cta = "real_offer")))).toEqual([
      "clips[0]: cta real_offer, but docs/lanes/regen-civics/real-offers.md has no real offers yet",
    ]);
  });
  test("the lane's rules apply to every other check the same way", () => {
    expect(errorsFor((b) => void (civics(b), clip0(b).title_options.pop()))).toEqual(["clips[0]: title_options must have exactly 3 entries"]);
    expect(errorsFor((b) => void (civics(b), (clip0(b).hook_line = "Pay \u2014 now.")))).toEqual(["clips[0]: no em-dashes in hooks, titles, or captions"]);
  });
  test("the model's schema asks for laugh types in Divine Union only", () => {
    type GoldSchema = { properties: { gold: { items: { required: string[]; properties: Record<string, unknown> } } } };
    const du = (modelOutputJsonSchema("divine-union") as GoldSchema).properties.gold.items;
    expect(modelOutputJsonSchema()).toEqual(modelOutputJsonSchema("divine-union"));
    expect(du.required).toEqual(["start", "end", "why", "laugh_type", "clip_score", "quote"]);
    const sincere = (modelOutputJsonSchema("regen-civics") as GoldSchema).properties.gold.items;
    expect(sincere.required).toEqual(["start", "end", "why", "clip_score", "quote"]);
    expect(sincere.properties).not.toHaveProperty("laugh_type");
  });
});
