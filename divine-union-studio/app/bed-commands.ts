// Music beds in Telegram (upgrades v2 item 6):
//   /beds [lane]            the lane's library
//   /beds sheet <lane>      ten Suno prompts for the lane (shared/bed-sheet.ts)
//   /beds make <lane> [n]   Eleven Music beds, only with BEDS_ELEVEN_MUSIC on
//   /bed fav 12             a favorite (again: not a favorite); the pick prefers favorites
//   /bed off 12, /bed on 12 out of new picks, or back in
//   /bed tier 12 pro        the plan it was made on (free, pro, premier, platinum)
import { bedSheet, bedSheetText } from "../shared/bed-sheet.ts";
import { bedLine, getBed, libraryOf, licenceKnown, parseBedId, parseTier, tierWord, updateBed } from "../shared/beds.ts";
import { FileBrandKits } from "../shared/brand.ts";
import { LANES, laneOf, parseLaneArg, type LaneId } from "../shared/lanes.ts";
import { MAX_COMPOSE, bedsInFlight, requestCompose } from "./bed-jobs.ts";
import type { Ctx } from "./context.ts";

const LANE_ARGS = LANES.map((l) => l.tags[0]).join(", ");
const tagOf = (lane: LaneId): string => laneOf(lane).tags[0]!;

/** The lane a command names, or the default lane with none; null for a word that is no lane. */
function laneArg(ctx: Ctx, arg: string | undefined): LaneId | null {
  return arg?.trim() ? parseLaneArg(arg) : ctx.deps.config.defaultLane;
}

async function silentLane(ctx: Ctx, lane: LaneId): Promise<boolean> {
  const kit = await (ctx.deps.brandKits ?? new FileBrandKits(ctx.deps.config.docsDir)).kitFor(lane, null);
  return kit.sound.bed_default === "silence";
}

/** /beds, /beds civics, /beds sheet du, /beds make civics 3. */
export async function bedsCommand(ctx: Ctx, args: string): Promise<void> {
  const send = (text: string) => ctx.deps.messenger.send(text);
  const [verb = "", ...rest] = args.trim().split(/\s+/).filter(Boolean);
  if (verb.toLowerCase() === "sheet") {
    const lane = laneArg(ctx, rest[0]);
    if (!lane) return void (await send(`No lane ${rest[0]}. Lanes: ${LANE_ARGS}.`));
    const kit = await (ctx.deps.brandKits ?? new FileBrandKits(ctx.deps.config.docsDir)).kitFor(lane, null);
    if (!kit.sound.sheet) return void (await send(`${laneOf(lane).label} has no bed sheet yet: its brand.json has no sound.sheet.`));
    return void (await send(bedSheetText(lane, bedSheet(kit))));
  }
  if (verb.toLowerCase() === "make") {
    const lane = laneArg(ctx, rest[0]);
    if (!lane || !rest[0]) return void (await send(`Which lane? /beds make ${tagOf(ctx.deps.config.defaultLane)} 3. Lanes: ${LANE_ARGS}.`));
    const n = rest[1] ? Number(rest[1]) : 3;
    if (!Number.isFinite(n) || n < 1) return void (await send(`How many? /beds make ${tagOf(lane)} 3 (at most ${MAX_COMPOSE}).`));
    const r = await requestCompose(ctx, lane, n);
    if (!ctx.deps.config.beds.elevenMusic) return void (await send(`Eleven Music beds are off; Suno is the source. /beds sheet ${tagOf(lane)} gives you the prompts.`));
    return void (await send(r.queued ? `Making ${r.count} Eleven Music bed${r.count === 1 ? "" : "s"} for ${laneOf(lane).label}, about $${(r.count * 0.2).toFixed(2)}.` : `Already making ${laneOf(lane).label} beds.`));
  }
  const lane = laneArg(ctx, verb);
  if (!lane) return void (await send(`No lane ${verb}. Lanes: ${LANE_ARGS}. Or /beds sheet ${tagOf(ctx.deps.config.defaultLane)}.`));
  const rows = await libraryOf(ctx.deps.db, lane);
  const coming = await bedsInFlight(ctx, lane);
  const label = laneOf(lane).label;
  const silent = (await silentLane(ctx, lane)) ? ", silent unless you ask for music" : "";
  const more = coming ? `${coming} more on the way in.` : null;
  if (!rows.length) {
    return void (await send([`No ${label} beds yet. /beds sheet ${tagOf(lane)} gives you 10 Suno prompts; send each back with #bed #${tagOf(lane)}.`, ...(more ? [more] : [])].join("\n")));
  }
  await send([`${label} beds (${rows.length})${silent}:`, ...rows.map(bedLine), ...(more ? [more] : []), "* is a favorite. /bed fav 12, /bed off 12, /bed tier 12 pro."].join("\n"));
}

/** /bed fav 12, /bed off 12, /bed on 12, /bed tier 12 pro. */
export async function bedCommand(ctx: Ctx, args: string): Promise<void> {
  const send = (text: string) => ctx.deps.messenger.send(text);
  const [verb = "", idArg = "", tierArg = ""] = args.trim().split(/\s+/);
  const usage = "Usage: /bed fav 12, /bed off 12, /bed on 12, or /bed tier 12 pro";
  const id = parseBedId(idArg);
  if (!["fav", "off", "on", "tier"].includes(verb.toLowerCase()) || id === null) return void (await send(usage));
  const bed = await getBed(ctx.deps.db, id);
  if (!bed || bed.status !== "ready") return void (await send(`No bed ${id} in the library. /beds lists them.`));
  switch (verb.toLowerCase()) {
    case "fav":
      await updateBed(ctx.deps.db, id, { favorite: !bed.favorite });
      return void (await send(bed.favorite ? `Bed ${id} is no longer a favorite.` : `Bed ${id} is a favorite now. New edits pick it first.`));
    case "off":
      await updateBed(ctx.deps.db, id, { active: false });
      return void (await send(`Bed ${id} is off. New edits won't pick it; pieces that have it keep it. /bed on ${id} brings it back.`));
    case "on":
      await updateBed(ctx.deps.db, id, { active: true });
      return void (await send(`Bed ${id} is back in the picks.`));
    case "tier": {
      const tier = parseTier(tierArg);
      if (!tier || tier === "paid") return void (await send(`Which plan? /bed tier ${id} pro (free, pro, premier or platinum).`));
      await updateBed(ctx.deps.db, id, { licenceTier: tier, licenceDate: new Date(), licenceNote: `${tierWord(tier)}, as Rye said with /bed tier` });
      return void (await send(licenceKnown(tier) ? `Bed ${id}: ${tierWord(tier)}, fine for posting. A Redo picks that up on pieces that have it.` : `Bed ${id}: ${tierWord(tier)}, so not for posting. Its pieces stay flagged.`));
    }
  }
}
