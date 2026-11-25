/*
 * PLACEHOLDER, replaced by lane D. The "visiting" stage of the wedding rite.
 * A stage is a default export with no props. It reads the wedding with
 * useWedding() and changes it with act().
 */

import { Page } from "@/components/wedding/kit";
import { STAGE_COPY } from "@shared/wedding/copy";

export default function VisitingStage() {
  const c = STAGE_COPY["visiting"];
  return <Page title={c.title} lead={c.lead} hand={c.hand} />;
}
