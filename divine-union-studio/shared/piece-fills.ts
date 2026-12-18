// A piece's planned fills (plan 2b, "Live spine, AI fills"), as the review
// room shows them (M1 1.7). The fills are order/1's piece.fills (1.2's Fill in
// shared/order-contract.ts), kept on the piece row's spec when G0 approved the
// plan. A fill has no id of its own, so the room names each by its place in
// the list: "f1" is the first. A piece's spec never changes after G0, so the
// names hold across its EDL versions.
import { Fill } from "./order-contract.ts";
import type { PieceRow } from "./review-source.ts";

export type NamedFill = Fill & { id: string };

/** The piece's fills, named f1, f2, ... An entry that isn't a valid fill is skipped (and keeps its number). */
export function fillsOf(piece: Pick<PieceRow, "spec">): NamedFill[] {
  const raw = (piece.spec as { fills?: unknown }).fills;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((f, i) => {
    const parsed = Fill.safeParse(f);
    return parsed.success ? [{ ...parsed.data, id: `f${i + 1}` }] : [];
  });
}
