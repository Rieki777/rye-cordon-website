/*
 * PLACEHOLDER, replaced by lane F. The "story" stage of the wedding rite.
 * A stage is a default export with no props. It reads the wedding with
 * useWedding() and changes it with act().
 */

import { Page } from "@/components/wedding/kit";
import { STAGE_COPY } from "@shared/wedding/copy";

export default function StoryStage() {
  const c = STAGE_COPY["story"];
  return <Page title={c.title} lead={c.lead} hand={c.hand} />;
}
