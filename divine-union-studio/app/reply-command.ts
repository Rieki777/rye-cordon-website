// /reply <comment text>: a comment Rye got on a Divine Union post, sorted and
// answered (stations/07-community/reply.ts). Divine Union only. Fails loudly:
// a run that can't finish says so and hands the comment back to Rye.
import { laneFromText, laneOf } from "../shared/lanes.ts";
import { replyMessage, replyToComment } from "../stations/07-community/reply.ts";
import type { Ctx } from "./context.ts";

export const REPLY_USAGE = "Usage: /reply <the comment, pasted>. Divine Union comments only.";

export async function replyCommand(ctx: Ctx, args: string): Promise<void> {
  const { messenger } = ctx.deps;
  const comment = args.trim();
  if (!comment) return void (await messenger.send(REPLY_USAGE));
  const tagged = laneFromText(comment);
  if (tagged && tagged.lane !== "divine-union") {
    return void (await messenger.send(`/reply is for Divine Union comments only, and this one is tagged ${laneOf(tagged.lane).label}.`));
  }
  try {
    const outcome = await replyToComment(ctx.deps, comment);
    await messenger.send(replyMessage(outcome));
  } catch (err) {
    console.error("/reply failed:", err);
    await messenger.send(`Couldn't sort that comment (${err instanceof Error ? err.message : String(err)}). Treat it as yours.`);
  }
}
