/*
 * PLACEHOLDER, replaced by lane F. The "settings" stage of the wedding rite.
 * A stage is a default export with no props. It reads the wedding with
 * useWedding() and changes it with act().
 */

import { Page } from "@/components/wedding/kit";
import { STAGE_COPY } from "@shared/wedding/copy";

export default function SettingsStage() {
  const c = STAGE_COPY["settings"];
  return <Page title={c.title} lead={c.lead} hand={c.hand} />;
}
