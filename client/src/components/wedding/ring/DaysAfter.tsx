/** @jsxRuntime automatic @jsxImportSource react */
/*
 * "The days after": small things for each day, as quiet cards the partners
 * can open. Each card tells what the books tell, with its book, chapter and
 * page, and says when a thought is only offered. Almost nothing here stores anything. The one
 * line to a beloved is saved as a journal note only if a partner chooses to
 * keep it. The two care cards (greeting the day, sleep) stay hidden until a
 * partner turns them on, and that choice lives in this browser only.
 * Partners only: it is never shown to a household or a guest.
 */

import { useState, type FormEvent } from "react";
import { Button, ButtonRow, Check, TextArea } from "@/components/wedding/kit";
import { TROUBLE, useWedding } from "@/components/wedding/store";
import { SOURCES } from "@shared/wedding/canon";
import { DAYS } from "@shared/wedding/copy";
import { harvestBySeason } from "@shared/wedding/land";
import { landToday, seasonOn } from "@shared/wedding/year";
import { LIMITS } from "@shared/wedding/types";
import { Fold, From } from "./Fold";
import { RulingCard } from "./RulingCard";
import { careKey, readCare, ripeNow, writeCare } from "./helpers";

const body = "m-0";

export function DaysAfter({ today: given }: { today?: string }) {
  const { view } = useWedding();
  if (view.role !== "partner" || !view.seat) return null;
  // lane TRUST: today on the land's own clock
  return <Cards seat={view.seat} today={given ?? landToday(view.clock)} />;
}

function Cards({ seat, today }: { seat: "a" | "b"; today: string }) {
  const { view } = useWedding();
  const plan = view.plan;
  const key = careKey(plan.id, seat);
  const [care, setCare] = useState(() => readCare(key));
  const alone = plan.kind === "land" && !plan.couple.seats.b.joined;
  const season = seasonOn(today, plan.land.hemisphere, view.clock ?? plan.land.facts?.lon);
  const ripe = ripeNow(plan.items, season);
  const counts = harvestBySeason(plan)[season];

  return (
    <section aria-labelledby="days-after">
      <h2 id="days-after" className="m-0 mb-1 text-2xl font-medium">
        {DAYS.title}
      </h2>
      <p className="m-0 mb-3">{DAYS.lead}</p>
      <div className="flex flex-col gap-2.5">
        <Fold title={DAYS.silence.title}>
          <p className={body}>{DAYS.silence.text}</p>
          <From lines={[SOURCES.silence, SOURCES.silenceAlso]} />
        </Fold>

        <Fold title={alone ? DAYS.beloved.alone : DAYS.beloved.title}>
          <p className={body}>{alone ? DAYS.beloved.aloneText : DAYS.beloved.text}</p>
          <OneLine alone={alone} noCircle={plan.kind === "land" && !plan.plantingDay} />
          <From lines={[SOURCES.beloved, SOURCES.belovedAlso]} />
        </Fold>

        <Fold title={DAYS.domain.title}>
          <p className={body}>{DAYS.domain.text}</p>
          <From lines={[SOURCES.domain, SOURCES.domainAlso]} />
        </Fold>

        <Fold title={DAYS.tending.title}>
          <p className={body}>{DAYS.tending.text}</p>
          <From lines={[SOURCES.tending, SOURCES.tendingAlso]} />
        </Fold>

        <Fold title={DAYS.ripe.title}>
          <p className={body}>{DAYS.ripe.text}</p>
          <div>
            <p className="wr-label m-0">
              {DAYS.ripe.seasonLead} {season === "autumn" ? "fall" : season}
            </p>
            {ripe.length === 0 ? (
              <p className="m-0 mt-1">{DAYS.ripe.none}</p>
            ) : (
              <>
                <ul className="m-0 mt-1 list-disc pl-5">
                  {ripe.slice(0, 10).map((r) => (
                    <li key={r.name}>
                      {r.name}
                      {r.qty > 1 ? ` (${r.qty})` : ""}
                    </li>
                  ))}
                </ul>
                {ripe.length > 10 ? <p className="wr-hint m-0 mt-1">{`and ${ripe.length - 10} more kinds on your design`}</p> : null}
                <p className="wr-hint m-0 mt-2">{DAYS.ripe.counts.replace("{n}", String(counts.count)).replace("{k}", String(counts.keeps))}</p>
              </>
            )}
          </div>
          <From lines={[SOURCES.ripe]} />
        </Fold>
      </div>

      <div className="mt-4">
        <h3 className="m-0 text-lg font-medium">{DAYS.care.title}</h3>
        <p className="m-0 mt-1">{DAYS.care.lead}</p>
        <Check
          label={DAYS.care.toggle}
          hint={DAYS.care.toggleHint}
          checked={care}
          onChange={(e) => {
            setCare(e.target.checked);
            writeCare(key, e.target.checked);
          }}
        />
        {care ? (
          <div className="mt-2 flex flex-col gap-2.5">
            <Fold title={DAYS.dawn.title} chip={DAYS.careChip}>
              <p className={body}>{DAYS.dawn.text}</p>
              <From lines={[SOURCES.dawn, SOURCES.dawnAlso]} />
            </Fold>
            <Fold title={DAYS.sleep.title} chip={DAYS.careChip}>
              <p className={body}>{DAYS.sleep.text}</p>
              <From lines={[SOURCES.sleep, SOURCES.sleepAlso]} />
            </Fold>
            <RulingCard />
          </div>
        ) : null}
      </div>
    </section>
  );
}

/** One line to a beloved. It is written here and goes nowhere unless it is kept in the journal. */
function OneLine({ alone, noCircle }: { alone: boolean; noCircle: boolean }) {
  const { act, busy, error } = useWedding();
  const [text, setText] = useState("");
  const [kept, setKept] = useState(false);

  async function keep(e: FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    const done = await act({ step: "journal.add", text: text.trim(), private: true });
    if (done) {
      setText("");
      setKept(true);
    }
  }

  return (
    <form onSubmit={keep}>
      <TextArea
        label={alone ? DAYS.beloved.lineAlone : DAYS.beloved.line}
        hint={DAYS.beloved.hint}
        rows={2}
        maxLength={LIMITS.note}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setKept(false);
        }}
      />
      <p className="wr-hint m-0">{alone ? DAYS.beloved.warnAlone : noCircle ? DAYS.beloved.warnLand : DAYS.beloved.warn}</p>
      <ButtonRow>
        <Button type="submit" variant="outline" disabled={busy || !text.trim()}>
          {alone ? DAYS.beloved.keepAlone : DAYS.beloved.keep}
        </Button>
      </ButtonRow>
      {kept ? (
        <p className="m-0" role="status">
          {alone ? DAYS.beloved.keptAlone : DAYS.beloved.kept}
        </p>
      ) : null}
      {error ? <p className="wr-error m-0">{TROUBLE[error]}</p> : null}
    </form>
  );
}
