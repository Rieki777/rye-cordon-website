/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The rite as a printed program: who speaks, then the day beat by beat, with
 * every line where it is said. The reader's own lines stand in the hand, the
 * beloved's and the families' in the serif, so each sees at a glance what is
 * theirs to say. What happens stands between the lines, as in a play.
 * The order and the lines come from shared/wedding/rite.ts.
 */

import type { CSSProperties } from "react";
import { Button } from "@/components/wedding/kit";
import { useStage } from "@/components/wedding/nav";
import { thumbStyle } from "@/components/wedding/map/thumb";
import { useWedding } from "@/components/wedding/store";
import { askerName, familyName, lineLabel, riteBeats, riteRoles, type Beat, type BeatId, type RiteLine, type RiteStep } from "@shared/wedding/rite";
import { coupleTitle, other, toldOf, who } from "@shared/wedding/terms";
import { LIMITS, type Seat } from "@shared/wedding/types";
import { RITE_PAGE as C } from "@shared/wedding/wordsCopy";
import { cap } from "../day/logic";
import OwnLine from "./OwnLine";

/** The small painted sign beside a beat, from the map's own art: dry branches that mark the edge, the mound, a garland, a sapling, a hive, a fire. */
const SIGNS: Partial<Record<BeatId, string>> = { dawn: "sticks.0", telling: "mound.0", crown: "vine.rose", "second-crown": "vine.hops", planting: "sapling.0", creatures: "skep.0", evening: "firering.0" };

function Sign({ beat }: { beat: BeatId }) {
  const name = SIGNS[beat];
  const style = name ? thumbStyle(name, 56) : null;
  if (!style) return null;
  return (
    <span className={name?.startsWith("vine.") ? "wrt-sign is-garland" : "wrt-sign"} aria-hidden="true">
      <span style={style as CSSProperties} />
    </span>
  );
}

export default function RiteProgram({ seat }: { seat: Seat }) {
  const { view, act, base } = useWedding();
  const { href } = useStage();
  const { plan } = view;
  const { teller, listener, both, crowner, crowned, each } = riteRoles(plan.settings);
  const n = (s: Seat) => cap(who(plan, s).call);
  const pair = (s: Seat, t: Seat) => `${n(s)} and ${who(plan, t).call}`;
  const families: Seat[] = [crowner, crowned];
  return (
    <article className="wrt" aria-labelledby="wrt-h">
      <header className="wrt-head">
        <h2 id="wrt-h" className="wrt-title">
          {C.title}
        </h2>
        <p className="wrt-names">{coupleTitle(plan)}</p>
      </header>

      <dl className="wrt-cast" aria-label={C.cast}>
        <div>
          <dt>{both ? C.tellBoth : C.tells}</dt>
          <dd>{both ? pair(teller, listener) : n(teller)}</dd>
        </div>
        <div>
          <dt>{each ? C.crownEach : C.crowns}</dt>
          <dd>{each ? pair(crowner, crowned) : n(crowner)}</dd>
        </div>
        {families.map((s) => (
          <div key={s} data-asker={s}>
            <dt>{C.asksFor(familyName(plan, s))}</dt>
            <dd>
              {s === seat ? (
                <OwnLine
                  as={`${base}:asks`}
                  label={C.askerLabel(familyName(plan, s))}
                  hint={C.askerHint}
                  start={askerName(plan, s)}
                  given=""
                  own={!!askerName(plan, s)}
                  open={askerName(plan, s) ? C.changeAsker : C.nameAsker}
                  done={C.done}
                  maxLength={LIMITS.name}
                  single
                  onKeep={(text) => {
                    const v = text.trim();
                    return v === askerName(plan, s) || act({ step: "couple.set", seat, rite: { asks: v || null } });
                  }}
                >
                  <span>{askerName(plan, s) || C.unnamed}</span>
                </OwnLine>
              ) : (
                <span>{askerName(plan, s) || C.unnamed}</span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      <p className="wrt-change">
        <Button variant="quiet" href={href("settings")}>
          {C.settings}
        </Button>
      </p>

      <ol className="wrt-beats">
        {riteBeats(plan).map((b) => (
          <BeatView key={b.id} beat={b} seat={seat} />
        ))}
      </ol>
      <p className="wr-hand wrt-witness">{C.witness}</p>
    </article>
  );
}

function BeatView({ beat, seat }: { beat: Beat; seat: Seat }) {
  return (
    <li className="wrt-beat" data-beat={beat.id}>
      <div className="wrt-beat-head">
        <Sign beat={beat.id} />
        <h3>{beat.title}</h3>
      </div>
      {beat.steps.map((s, i) => (
        <Step key={s.k === "say" ? s.line.id : `${s.k}${i}`} step={s} seat={seat} before={beat.steps[i - 1]} />
      ))}
    </li>
  );
}

function Step({ step, seat, before }: { step: RiteStep; seat: Seat; before?: RiteStep }) {
  const { view, act, base } = useWedding();
  const { href } = useStage();
  const { plan } = view;
  switch (step.k) {
    case "do":
      return <p className="wrt-do">{step.text}</p>;
    case "plant":
      return <p className="wrt-plant">{step.text}</p>;
    case "tell":
      return (
        <p className="wrt-do">
          {C.telling}{" "}
          <Button variant="quiet" className="wrt-way" href={href("print")}>
            {C.tellingLink}
          </Button>
        </p>
      );
    case "more":
      return <p className="wrt-do">{C.more}</p>;
    case "say":
      return <Line line={step.line} seat={seat} before={before?.k === "say" ? before.line : undefined} />;
    case "add": {
      const them = toldOf(plan, step.seat);
      if (step.seat !== seat) return <p className="wrt-do wrt-secret">{step.kept ? C.addTheirs(them) : C.addTheirsMay(them)}</p>;
      const beloved = toldOf(plan, other(seat));
      return (
        <div className={step.text ? "wrt-say is-mine wrt-secret" : "wrt-secret"} data-surprise>
          {step.text ? <p className="wrt-who">{C.addKept}</p> : null}
          <OwnLine
            as={`${base}:adds`}
            label={C.addLabel}
            hint={C.addHint(beloved)}
            start={step.text ?? ""}
            given=""
            own={!!step.text}
            open={step.text ? C.change : C.addOpen}
            openMore={step.text ? C.addLabel : undefined}
            done={C.done}
            maxLength={LIMITS.words}
            onKeep={(text) => {
              const v = text.trim();
              return v === (step.text ?? "") || act({ step: "couple.set", seat, rite: { adds: v || null } });
            }}
          >
            {step.text ? <p className="wrt-line" dir="auto">{step.text}</p> : <p className="wrt-do">{C.addNone}</p>}
          </OwnLine>
        </div>
      );
    }
  }
}

function Line({ line, seat, before }: { line: RiteLine; seat: Seat; before?: RiteLine }) {
  const { view, act, base } = useWedding();
  const label = lineLabel(view.plan, line, seat, before);
  const key = line.key;
  const mine = line.by === seat && !!key;
  // words of their own may run from right to left; a given line is always English, whatever name it begins with
  const said = (
    <p className="wrt-line" dir={line.own ? "auto" : undefined}>
      {line.text}
    </p>
  );
  return (
    <div className={mine ? "wrt-say is-mine" : key ? "wrt-say" : "wrt-say is-asked"} data-line={line.id}>
      <p className="wrt-who">{label}</p>
      {mine ? (
        <OwnLine
          as={`${base}:${line.id}`}
          label={C.yourWay}
          hint={C.emptied}
          start={line.text}
          given={line.given}
          own={!!line.own}
          open={line.own ? C.change : C.mine}
          openMore={line.text}
          back={C.back}
          done={C.done}
          maxLength={LIMITS.words}
          onKeep={(text) => {
            const v = text.trim();
            // the given line is never stored as theirs, so it keeps following the names and the words they choose
            const next = !v || v === line.given ? null : v;
            return next === (line.own ? line.text : null) || act({ step: "couple.set", seat, rite: { lines: { [key]: next } } });
          }}
        >
          {said}
        </OwnLine>
      ) : (
        said
      )}
    </div>
  );
}
