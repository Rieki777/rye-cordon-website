/** @jsxRuntime automatic @jsxImportSource react */
/*
 * "Our words": the words of the day, in the order they are said. The whole
 * rite stands ready (RiteProgram), and each partner may say their own lines
 * their way. Under it is room for anything more they want to say (MoreWords).
 * Each partner writes only their own and reads the other's, but for one thing:
 * what the one who sets the crown will add to the land is a surprise, and the
 * server never sends it to the other. Nobody but the two partners is sent any
 * of this page.
 */

import { Card, CanonPanel, Page } from "@/components/wedding/kit";
import { useWedding } from "@/components/wedding/store";
import { WORDS_PANEL } from "@shared/wedding/canon";
import { STAGE_COPY } from "@shared/wedding/copy";
import { riteRoles } from "@shared/wedding/rite";
import { who } from "@shared/wedding/terms";
import type { Seat } from "@shared/wedding/types";
import { RITE_PAGE } from "@shared/wedding/wordsCopy";
import { cap } from "../day/logic";
import MoreWords from "./MoreWords";
import RiteProgram from "./RiteProgram";
import "@/styles/wedding-rite.css";

export default function WordsStage() {
  const { view } = useWedding();
  if (view.role !== "partner" || !view.seat) {
    return <Page title="This page is for the couple" lead="Our words are private to the two partners." />;
  }
  return <Words seat={view.seat} />;
}

function Words({ seat }: { seat: Seat }) {
  const { view, sample } = useWedding();
  const c = STAGE_COPY.words;
  const plan = view.plan;
  const waiting = plan.couple.seats[seat].rite?.adds;
  return (
    <Page eyebrow={`${cap(who(plan, seat).call)} · private to the two of you`} title={c.title} lead={c.lead} hand={c.hand}>
      <p className="wrt-books">{RITE_PAGE.books}</p>
      {plan.couple.together ? <p className="m-0 mt-3">{RITE_PAGE.together}</p> : null}
      <p className="m-0 mt-3">
        {RITE_PAGE.ready} {RITE_PAGE.private}
      </p>
      {sample ? (
        <p className="m-0 mt-3 text-[0.95rem]" style={{ color: "var(--wr-soft)" }}>
          Change anything you like: it is gone when you reload.
        </p>
      ) : null}

      <RiteProgram seat={seat} />

      {waiting && riteRoles(plan.settings).crowner !== seat ? (
        <Card className="mt-4" data-surprise-waits>
          <p className="m-0">{RITE_PAGE.addWaits}</p>
          <p className="wr-hand m-0 mt-2 whitespace-pre-line [overflow-wrap:anywhere]" dir="auto">{waiting}</p>
        </Card>
      ) : null}

      <MoreWords seat={seat} />

      <div className="mt-8">
        <CanonPanel panel={WORDS_PANEL} />
      </div>
    </Page>
  );
}
