/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The "day" stage. Nobody holds a phone through the day: the speech is read
 * from paper. The people putting it on get a calm page with Share locations
 * and the print pack; each household and guest gets "Where your things go",
 * their own spots on the map and the walk from the gate. The page follows
 * the design at the store's ordinary pace; nothing here asks faster.
 */

import { useWedding } from "@/components/wedding/store";
import PartnerDay from "./PartnerDay";
import WhereThingsGo from "./WhereThingsGo";

export default function DayStage() {
  const { view } = useWedding();
  return view.role === "partner" ? <PartnerDay /> : <WhereThingsGo />;
}
