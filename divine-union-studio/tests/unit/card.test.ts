import { expect, test } from "vitest";
import { copyHeader, copyParts, flagLines, longformParts, renderClipCard, renderLongformCard, timecode } from "../../stations/05-review/card.ts";
import { parseButton } from "../../stations/05-review/review.ts";
import { briefOf } from "../helpers/builders.ts";

const SOURCE = "01J8X0000000000000000000CD";
const brief = briefOf(SOURCE);
const clip = brief.clips[0] as (typeof brief.clips)[number];

test("the card is the v1 edit list: in and out points, hook, captions, flags", () => {
  const card = renderClipCard(42, 1, { ...clip, risk_flags: ["money_mention", "health_claim"], flag_notes: ["money_mention: 'pay' at 13.0s", "health_claim: 'cure' at 14.0s"] }, brief, 0);
  expect(card.text).toBe(
    [
      "#42-1  0:12.4 to 0:21.1 (8.7s), deadpan",
      "Hook (spoken): There is a tax on your aura.",
      "Title: A Gentle Transmission on the Aura Tax",
      "YouTube Shorts: The aura tax, explained. a comedy ministry",
      "TikTok: You have been avoiding this video for four lifetimes. #satire",
      "Instagram: The aura tax is four hundred.\nPer aura.\n#satire",
      "",
      "RED FLAG: health_claim: 'cure' at 14.0s",
      "Flag: money_mention: 'pay' at 13.0s",
      "",
      "Check the frame: no minors, no audience faces without a release.",
    ].join("\n"),
  );
  expect(card.buttons).toEqual([[{ text: "Approve", data: `a:${clip.clip_id}` }, { text: "Redo", data: `r:${clip.clip_id}` }, { text: "Kill", data: `k:${clip.clip_id}` }]]);
});

test("after three Redos the card offers only Approve and Kill", () => {
  expect(renderClipCard(42, 1, clip, brief, 3).buttons[0]?.map((b) => b.text)).toEqual(["Approve", "Kill"]);
});

test("button data fits Telegram's 64-byte limit and parses back", () => {
  for (const b of renderClipCard(42, 1, clip, brief, 0).buttons.flat()) expect(Buffer.byteLength(b.data)).toBeLessThanOrEqual(64);
  expect(parseButton(`r:${clip.clip_id}`)).toEqual({ action: "redo", clipId: clip.clip_id });
  expect(parseButton("zz")).toBeNull();
});

test("long-form card and copy-ready text", () => {
  const card = renderLongformCard(42, `${SOURCE}-long`, {
    worth_it: true, target_length_sec: 480, title_options: ["A", "B", "C"], description: "d", thumbnail_concepts: ["t"], edit_notes: "Open on the price.", risk_flags: [], flag_notes: [], segments: [],
  });
  expect(card.text.split("\n")[0]).toBe("#42-long  long-form, about 8 min");
  expect(card.text.split("\n").at(-1)).toBe("Check the frame: no minors, no audience faces without a release.");
  expect(card.buttons[0]?.map((b) => b.text)).toEqual(["Approve", "Kill"]);
  const lf = longformParts({ worth_it: true, target_length_sec: 480, title_options: ["A", "B", "C"], description: "d", thumbnail_concepts: [], edit_notes: "", risk_flags: [], flag_notes: [], segments: [] });
  expect(copyHeader("#42-long", lf)).toBe("Approved #42-long. Copy-ready, one message each: title option 1, title option 2, title option 3, description.");
});

test("copy-ready parts are bare text, in posting order", () => {
  expect(copyParts(clip)).toEqual([
    { label: "YouTube Shorts title", text: "A Gentle Transmission on the Aura Tax" },
    { label: "YouTube Shorts caption", text: "The aura tax, explained. a comedy ministry" },
    { label: "TikTok caption", text: "You have been avoiding this video for four lifetimes. #satire" },
    { label: "Instagram caption", text: "The aura tax is four hundred.\nPer aura.\n#satire" },
  ]);
});

test("small helpers", () => {
  expect(timecode(75.25)).toBe("1:15.3");
  expect(flagLines(["pseudo_medical"], [])).toEqual(["Flag: pseudo_medical"]);
});
