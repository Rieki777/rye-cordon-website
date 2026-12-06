/** @jsxRuntime automatic @jsxImportSource react */
/*
 * At the family tree the books ask you to speak your names to the soil. This
 * card notes in the journal that you did. It shows on that tree's own page.
 */

import { Button, ButtonRow, Card } from "@/components/wedding/kit";
import { useWedding } from "@/components/wedding/store";
import { SOURCES } from "@shared/wedding/canon";
import { KINFOLK } from "@shared/wedding/copy";
import type { Journal } from "@shared/wedding/types";
import { From } from "./Fold";

/** At the family tree, the books ask you to speak your name to the soil. This notes that you did, as a journal entry on the tree. */
export function NamesHere({ itemId, notes }: { itemId: string; notes: Journal[] }) {
  const { view, act, busy } = useWedding();
  const alone = view.plan.kind === "land" && !view.plan.couple.seats.b.joined;
  const said = alone ? KINFOLK.names.doneAlone : KINFOLK.names.done;
  const done = notes.some((n) => n.text === said);
  return (
    <Card tone="gold" as="section" aria-label={alone ? "Speaking your name here" : "Speaking your names here"}>
      <p className="m-0">{KINFOLK.names.text}</p>
      <div className="mt-2">
        <From lines={[SOURCES.names]} />
      </div>
      <ButtonRow className="!mt-2">
        <Button variant="outline" disabled={busy || done} onClick={() => void act({ step: "journal.add", itemId, text: said })}>
          {done ? "Noted in the journal" : alone ? KINFOLK.names.buttonAlone : KINFOLK.names.button}
        </Button>
      </ButtonRow>
    </Card>
  );
}
