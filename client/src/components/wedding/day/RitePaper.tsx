/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The rite on paper: the whole day to read from on the mound, with the
 * telling of the land in the middle of it, every line in its order with who
 * says it, and everyone planting at its true place, after the thanks. The
 * surprise is on the paper only when the one who wrote it prints it: nobody
 * else's page is ever sent it, so the other paper says that there is one.
 */

import type { ReactNode } from "react";
import { lineLabel, riteBeats, type RiteStep } from "@shared/wedding/rite";
import { other, who } from "@shared/wedding/terms";
import { VOW_PARTS, type View } from "@shared/wedding/types";
import { RITE_PAGE, RITE_PRINT } from "@shared/wedding/wordsCopy";
import { scrub, scrubLines } from "./logic";

export default function RitePaper({ view, telling }: { view: View; telling: ReactNode }) {
  const { plan } = view;
  const written = Object.values(plan.couple.seats).some((s) => VOW_PARTS.some((p) => s.vows?.[p]?.trim()));
  const step = (s: RiteStep, i: number, all: RiteStep[]) => {
    switch (s.k) {
      case "do":
        return (
          <p key={i} className="wp-do">
            {scrub(s.text)}
          </p>
        );
      case "tell":
        return <div key={i}>{telling}</div>;
      case "plant":
        return (
          <p key={i} className="wp-plant" data-plant-at-once>
            {s.text}
          </p>
        );
      case "more":
        return (
          <p key={i} className="wp-do">
            {written ? RITE_PRINT.moreSheet : RITE_PRINT.more}
          </p>
        );
      case "add": {
        const them = who(plan, s.seat).call;
        return s.text ? (
          <p key={i} className="wp-say" data-surprise>
            <small>{scrub(lineLabel(plan, { by: s.seat, to: "all" }))}</small>
            <span dir="auto">{scrubLines(s.text)}</span>
            <em>{RITE_PRINT.secret(who(plan, other(s.seat)).call)}</em>
          </p>
        ) : (
          <p key={i} className="wp-do">
            {scrub(s.kept ? RITE_PRINT.surprise(them) : RITE_PAGE.addTheirsMay(them))}
          </p>
        );
      }
      case "say": {
        const before = all[i - 1];
        return (
          <p key={i} className={s.line.key ? "wp-say" : "wp-say is-asked"} data-line={s.line.id}>
            <small>{scrub(lineLabel(plan, s.line, undefined, before?.k === "say" ? before.line : undefined))}</small>
            {s.line.own ? <span dir="auto">{scrubLines(s.line.text)}</span> : scrubLines(s.line.text)}
          </p>
        );
      }
    }
  };
  return (
    <>
      {riteBeats(plan).map((b) => (
        <section key={b.id} className="wp-beat" aria-labelledby={`wp-beat-${b.id}`} data-beat={b.id}>
          <h3 id={`wp-beat-${b.id}`} className="wp-h2">
            {scrub(b.title)}
          </h3>
          {b.steps.map(step)}
        </section>
      ))}
      <p className="wp-witness">{RITE_PAGE.witness}</p>
    </>
  );
}
