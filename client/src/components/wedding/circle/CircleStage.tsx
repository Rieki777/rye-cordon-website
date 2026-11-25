/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The "circle" stage. The couple see the registry; a household or an open
 * guest sees the land and the gifts, or one gift when the address names it
 * (<base>/circle/<itemId>).
 */

import { useStage } from "@/components/wedding/nav";
import { useWedding } from "@/components/wedding/store";
import GiftPage from "./GiftPage";
import GuestCircle from "./GuestCircle";
import Registry from "./Registry";

export default function CircleStage() {
  const { view } = useWedding();
  const { id } = useStage();
  if (view.role === "partner") return <Registry id={id} />;
  return id ? <GiftPage id={id} /> : <GuestCircle />;
}
