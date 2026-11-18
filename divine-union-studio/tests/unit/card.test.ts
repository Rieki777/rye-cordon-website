import { expect, test } from "vitest";
import type { Clip } from "../../shared/contract.ts";
import {
  copyHeader,
  copyParts,
  fitLines,
  flagLines,
  longformParts,
  renderClipCard,
  renderClipVideoCard,
  renderLongformCard,
  renderLongformVideoCard,
  runningTime,
  timecode,
} from "../../stations/05-review/card.ts";
import { parseButton } from "../../stations/05-review/review.ts";
import { briefOf, longformOf } from "../helpers/builders.ts";

const SOURCE = "01J8X0000000000000000000CD";
const brief = briefOf(SOURCE);
const clip = brief.clips[0] as (typeof brief.clips)[number];

test("the card is the v1 edit list: in and out points, hook, captions, flags", () => {
  const card = renderClipCard(42, 1, { ...clip, risk_flags: ["money_mention", "health_claim"], flag_notes: ["money_mention: 'pay' at 13.0s", "health_claim: 'cure' at 14.0s"] }, brief, 0);
  expect(card.text).toBe(
    [
      "#42-1  Divine Union  0:12.4 to 0:21.1 (8.7s), deadpan",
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
    worth_it: true, target_length_sec: 480, title_options: ["A", "B", "C"], description: "d", thumbnail_concepts: ["t"], edit_notes: "Open on the price.", risk_flags: [], flag_notes: [], segments: [], approve_odds: 0.5,
  }, brief);
  expect(card.text.split("\n")[0]).toBe("#42-long  Divine Union  long-form, about 8 min");
  expect(card.text.split("\n").at(-1)).toBe("Check the frame: no minors, no audience faces without a release.");
  expect(card.buttons[0]?.map((b) => b.text)).toEqual(["Approve", "Kill"]);
  const lf = longformParts({ worth_it: true, target_length_sec: 480, title_options: ["A", "B", "C"], description: "d", thumbnail_concepts: [], edit_notes: "", risk_flags: [], flag_notes: [], segments: [], approve_odds: 0.5 });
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
  expect(runningTime(481.4)).toBe("8:01");
  expect(runningTime(59.6)).toBe("1:00");
  expect(flagLines(["pseudo_medical"], [])).toEqual(["Flag: pseudo_medical"]);
});

test("a video card's caption is the card without the per-platform captions, which come with Approve", () => {
  const card = renderClipVideoCard(42, 1, clip, brief, 0);
  expect(card.text).toBe(
    [
      "#42-1  Divine Union  0:12.4 to 0:21.1 (8.7s), deadpan",
      "Hook (spoken): There is a tax on your aura.",
      "Title: A Gentle Transmission on the Aura Tax",
      "",
      "Flag: money_mention: 'four hundred' at 15.0s",
      "",
      "Check the frame: no minors, no audience faces without a release.",
    ].join("\n"),
  );
  expect(card.buttons).toEqual(renderClipCard(42, 1, clip, brief, 0).buttons);
  expect(renderClipVideoCard(42, 1, clip, brief, 3).buttons[0]?.map((b) => b.text)).toEqual(["Approve", "Kill"]);
});

test("a video card's caption fits Telegram's 1024 characters and keeps every flag", () => {
  const long: Clip = {
    ...clip,
    title_options: ["T".repeat(300), "B", "C"],
    risk_flags: ["money_mention", "health_claim"],
    flag_notes: [`money_mention: ${"a very long note ".repeat(60)}`, "health_claim: 'cure' at 14.0s"],
  };
  const lines = renderClipVideoCard(42, 1, long, brief, 0).text.split("\n");
  expect(lines.join("\n").length).toBeLessThanOrEqual(1024);
  expect(lines[0]).toBe("#42-1  Divine Union  0:12.4 to 0:21.1 (8.7s), deadpan");
  expect(lines).toContain("RED FLAG: health_claim: 'cure' at 14.0s");
  expect(lines.find((l) => l.startsWith("Flag: money_mention: a very long note"))?.endsWith("...")).toBe(true);
  expect(lines.at(-1)).toBe("Check the frame: no minors, no audience faces without a release.");
  expect(lines.some((l) => /^(YouTube Shorts|TikTok|Instagram):/.test(l))).toBe(false);
});

test("the long-form's rough cut card: its running time, the titles, and edit notes cut to fit", () => {
  const lf = longformOf({ edit_notes: "Open on the price. ".repeat(100) });
  const render = { path: "x.mp4", srt_path: "x.srt", duration_sec: 481.4, width: 1920, height: 1080, bytes: 1, rendered_at: "2026-09-28T20:19:40Z" };
  const card = renderLongformVideoCard(42, `${SOURCE}-long`, lf, render, brief);
  const lines = card.text.split("\n");
  expect(card.text.length).toBeLessThanOrEqual(1024);
  expect(lines.slice(0, 4)).toEqual(["#42-long  Divine Union  rough cut, 8:01", "Titles:", "1. A", "2. B"]);
  expect(lines[5]).toMatch(/^Edit notes: Open on the price\. .*\.\.\.$/);
  expect(lines.at(-1)).toBe("Check the frame: no minors, no audience faces without a release.");
  expect(card.buttons).toEqual([[{ text: "Approve", data: `a:${SOURCE}-long` }, { text: "Kill", data: `k:${SOURCE}-long` }]]);
});

test("approve_odds never shows on a card", () => {
  const odds = { ...clip, approve_odds: 0.37 };
  const lf = longformOf({ approve_odds: 0.37 });
  const render = { path: "x.mp4", srt_path: "x.srt", duration_sec: 481.4, width: 1920, height: 1080, bytes: 1, rendered_at: "2026-09-28T20:19:40Z" };
  const texts = [
    renderClipCard(42, 1, odds, brief, 0).text,
    renderClipVideoCard(42, 1, odds, brief, 0).text,
    renderLongformCard(42, `${SOURCE}-long`, lf, brief).text,
    renderLongformVideoCard(42, `${SOURCE}-long`, lf, render, brief).text,
  ];
  for (const text of texts) expect(text).not.toMatch(/0\.37|37%|odds/i);
});

test("fitLines cuts the longest lines first, to one length, and leaves the short ones whole", () => {
  expect(fitLines(["a", "b"], 10)).toBe("a\nb");
  expect(fitLines(["short", "x".repeat(50), "y".repeat(30)], 40)).toBe(`short\n${"x".repeat(13)}...\n${"y".repeat(13)}...`);
});

// WP 0.4: a card's buttons carry its gate.
const GATE = "01J8X00000000000000000GATE";

test("with a gate, the buttons carry the gate and the letter", () => {
  expect(renderClipCard(42, 1, clip, brief, 0, GATE).buttons).toEqual([
    [
      { text: "Approve", data: `g:${GATE}:a` },
      { text: "Redo", data: `g:${GATE}:r` },
      { text: "Kill", data: `g:${GATE}:k` },
    ],
  ]);
  expect(renderClipVideoCard(42, 1, clip, brief, 3, GATE).buttons).toEqual([[{ text: "Approve", data: `g:${GATE}:a` }, { text: "Kill", data: `g:${GATE}:k` }]]);
  const lf = longformOf();
  expect(renderLongformCard(42, `${SOURCE}-long`, lf, brief, GATE).buttons).toEqual([[{ text: "Approve", data: `g:${GATE}:a` }, { text: "Kill", data: `g:${GATE}:k` }]]);
});

test("gate button data fits Telegram's 64-byte limit, even with the longest clip id, and parses back", () => {
  const longest = { ...clip, clip_id: "x".repeat(40) };
  const datas = [
    ...renderClipCard(42, 1, longest, brief, 0, GATE).buttons.flat(),
    ...renderClipCard(42, 1, longest, brief, 0).buttons.flat(),
    ...renderLongformCard(42, "x".repeat(40), longformOf(), brief, GATE).buttons.flat(),
  ].map((b) => b.data);
  for (const data of datas) expect(Buffer.byteLength(data)).toBeLessThanOrEqual(64);
  expect(Buffer.byteLength(`g:${GATE}:a`)).toBe(30);
  expect(parseButton(`g:${GATE}:a`)).toEqual({ action: "approve", gateId: GATE });
  expect(parseButton(`g:${GATE}:r`)).toEqual({ action: "redo", gateId: GATE });
  expect(parseButton(`g:${GATE}:k`)).toEqual({ action: "kill", gateId: GATE });
  expect(parseButton(`g:${GATE}:x`)).toBeNull();
  expect(parseButton(`k:${SOURCE}-long`)).toEqual({ action: "kill", clipId: `${SOURCE}-long` });
});
