/*
 * PLACEHOLDER, replaced by lane C. The "design" stage of the wedding rite.
 * A stage is a default export with no props. It reads the wedding with
 * useWedding() and changes it with act().
 */

import { Page } from "@/components/wedding/kit";
import { STAGE_COPY } from "@shared/wedding/copy";

export default function DesignStage() {
  const c = STAGE_COPY["design"];
  return <Page title={c.title} lead={c.lead} hand={c.hand} />;
}
