/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The "day" stage of the wedding rite: the speech from the mound, the words
 * and the crowning, and the planting. The couple get the reader. Households
 * and guests get a calm phone that turns gold when it is their turn. The
 * phone refreshes every few seconds; the printed pack is the plan.
 */

import { usePace, useWedding } from "@/components/wedding/store";
import GuestDay from "./GuestDay";
import PartnerDay from "./PartnerDay";

export default function DayStage() {
  const { view } = useWedding();
  usePace(2500);
  return view.role === "partner" ? <PartnerDay /> : <GuestDay />;
}
