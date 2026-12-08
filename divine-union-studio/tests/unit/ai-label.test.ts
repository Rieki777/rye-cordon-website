// Red-team M14 (2026-11-19): the AI label read only ai_generated. Now it is
// true when any EDL asset is generated (ai_generated, or license
// "generated"), when the lane's or series' kit carries a disclosure line
// (the Priestess series), or when the piece is a music video. Computed,
// never typed, never flipped to pass a check.
import { expect, test } from "vitest";
import type { Asset } from "../../shared/edl.ts";
import { aiLabelFor } from "../../stations/16-package/station.ts";
import { kitOf } from "../helpers/check.ts";

const font: Asset = { id: "font", kind: "font", license: "OFL", ai_generated: false, commercial_rights: false };

test("no generated asset, no disclosure, not a music video: no AI label", async () => {
  expect(aiLabelFor({ assets: [font] }, await kitOf("divine-union"), "short")).toBe(false);
});

test("an asset marked ai_generated, or licensed as generated, sets the label", async () => {
  const kit = await kitOf("divine-union");
  expect(aiLabelFor({ assets: [font, { ...font, id: "sky", kind: "image", ai_generated: true }] }, kit, "short")).toBe(true);
  // The license says generated though the flag was left false.
  expect(aiLabelFor({ assets: [font, { ...font, id: "sky", kind: "image", license: "generated" }] }, kit, "short")).toBe(true);
});

test("a series whose kit carries a disclosure line (the Priestess) is labeled", async () => {
  expect(aiLabelFor({ assets: [font] }, await kitOf("regen-civics", "Priestess"), "short")).toBe(true);
  expect(aiLabelFor({ assets: [font] }, await kitOf("regen-civics"), "short")).toBe(false);
});

test("a music video is always labeled (docs/plans/2026-11-19-music-videos.md)", async () => {
  expect(aiLabelFor({ assets: [font] }, await kitOf("regen-civics"), "music_video")).toBe(true);
});
