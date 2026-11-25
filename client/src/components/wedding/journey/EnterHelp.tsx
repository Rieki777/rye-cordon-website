/*
 * PLACEHOLDER, replaced by lane F. Shown at /w when there is no key in the
 * address, or the key did not open anything: how to get back in.
 */

import { Page } from "@/components/wedding/kit";
import { TROUBLE, type Trouble } from "@/components/wedding/store";

export default function EnterHelp({ trouble }: { trouble: Trouble | null }) {
  return <Page title="Open your wedding link" lead={trouble ? TROUBLE[trouble] : "A wedding opens from the link you were sent."} />;
}
