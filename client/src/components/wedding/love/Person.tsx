/** @jsxRuntime automatic @jsxImportSource react */
/*
 * One person's chart, from their facts (lane 6a): who they are in Human Design
 * in a sentence each, the bodygraph to tap, the 26 places in their sky, the two
 * lines of their profile and the eleven Gene Keys spheres as cards to turn
 * over. Everything said comes from shared/wedding/love/facts.ts.
 */

import { useState, type ReactNode } from "react";
import type { Center } from "@shared/wedding/love/geneKeys";
import { BODIES, CENTER_NAMES } from "@shared/wedding/love/geneKeys";
import { bodyName, type GateFact, type LineFact, type PersonFacts, type SphereFact } from "@shared/wedding/love/facts";
import { CHARTS } from "@shared/wedding/love/copy";
import { Bodygraph, COLOURS, ExplainPanel, centerChips, pickAndShow, samePick, useGraphPick, type CenterState, type Mark } from "./Bodygraph";

/* ---------------- a card to turn over ---------------- */

export function FlipCard({ front, back, label, className = "" }: { front: ReactNode; back: ReactNode; label: string; className?: string }) {
  const [over, setOver] = useState(false);
  return (
    <button type="button" className={`lv-flip ${over ? "lv-flip-over" : ""} ${className}`} aria-expanded={over} aria-label={over ? undefined : label} onClick={() => setOver((o) => !o)}>
      <span className="lv-flip-inner">
        <span className="lv-face lv-front" aria-hidden={over}>
          {front}
          <span className="lv-turn" aria-hidden="true">
            {CHARTS.turn}
          </span>
        </span>
        <span className="lv-face lv-back" aria-hidden={!over}>
          {back}
          <span className="lv-turn" aria-hidden="true">
            {CHARTS.turnBack}
          </span>
        </span>
      </span>
    </button>
  );
}

/** Six lines, read from the bottom up. The first of a profile is solid, the second a ring. */
export function LinesGlyph({ lines, size = "normal" }: { lines: [number, number]; size?: "normal" | "small" }) {
  return (
    <span aria-hidden="true" className={`lv-glyph ${size === "small" ? "lv-glyph-sm" : ""}`}>
      {[1, 2, 3, 4, 5, 6].map((n) => (
        <span key={n} className={n === lines[0] ? "lv-glyph-a" : n === lines[1] ? "lv-glyph-b" : ""} />
      ))}
    </span>
  );
}

/** "Line 2 · Hermit" over "Gene Keys: Dancer": both names, every time. */
export function BothNames({ l, pattern = false }: { l: LineFact; pattern?: boolean }) {
  return (
    <span className="lv-names">
      <span className="lv-hd">
        {CHARTS.lineName(l.line, l.hd)}
      </span>
      <span className="lv-gk">{pattern ? CHARTS.patternName(l.gk) : CHARTS.gkName(l.gk)}</span>
    </span>
  );
}

function SphereCard({ s }: { s: SphereFact }) {
  const head = (
    <>
      <span className="lv-sphere-name">{s.name}</span>
      <span className="lv-sphere-tag">{s.tagline}</span>
      <span className="lv-key">{s.keyLine}</span>
    </>
  );
  // the Venus spheres say everything at once: a pattern's name is never shown without its sentence
  if (s.sequence === "venus") {
    return (
      <div className="lv-card lv-sphere" data-sphere={s.sphere}>
        {head}
        <BothNames l={s} pattern={s.pattern} />
        <span className="lv-about">{s.about}</span>
        {s.moon ? <span className="lv-hint">{CHARTS.moonNote}</span> : null}
      </div>
    );
  }
  return (
    <FlipCard
      className="lv-sphere"
      label={`${s.name}, ${s.keyLine}, ${CHARTS.lineName(s.line, s.hd)}, ${CHARTS.gkName(s.gk)}. ${CHARTS.turn}`}
      front={
        <span className="lv-stack" data-sphere={s.sphere}>
          {head}
          <BothNames l={s} />
        </span>
      }
      back={
        <span className="lv-stack">
          <span className="lv-sphere-name">{s.name}</span>
          <span className="lv-about">{s.about}</span>
          <span className="lv-hint">{CHARTS.gateTheme(s.gate, s.gateTheme)}</span>
        </span>
      }
    />
  );
}

const GLYPH: Record<string, string> = {
  Sun: "☉", Earth: "⊕", NorthNode: "☊", SouthNode: "☋", Moon: "☽", Mercury: "☿", Venus: "♀", Mars: "♂",
  Jupiter: "♃", Saturn: "♄", Uranus: "♅", Neptune: "♆", Pluto: "♇",
};

/* ---------------- one person ---------------- */

export function PersonView({ person, note, children }: { person: PersonFacts; note?: string; children?: ReactNode }) {
  const { picked, home, pick } = useGraphPick();
  const you = person.who === "you";

  const marks: Record<number, Mark> = {};
  for (const g of person.gates) {
    const m = (marks[g.gate] ??= { a: false, b: false });
    if (g.side === "personality") m.a = true;
    else m.b = true;
  }
  const centers = Object.fromEntries(person.centers.map((c) => [c.center, c.defined ? "defined" : "open"])) as Record<Center, CenterState>;

  const explain = (): { title: string; text: string[] } => {
    if (!picked) return { title: CHARTS.tapTitle, text: [CHARTS.tapLead] };
    if (picked.kind === "center") {
      const c = person.centers.find((x) => x.center === picked.center)!;
      return { title: CHARTS.centerTitle(c.name, c.defined), text: [c.about] };
    }
    if (picked.kind === "channel") {
      const c = person.channels.find((x) => x.id === picked.id)!;
      return { title: CHARTS.channelTitle(c.gates[0], c.gates[1], c.title), text: [c.about, CHARTS.channelBetween(c.centers[0], c.centers[1])] };
    }
    const acts = person.gates.filter((g) => g.gate === picked.gate);
    return { title: CHARTS.gateTitle(picked.gate, acts[0].theme), text: [acts[0].about, ...acts.slice(1).map((g) => CHARTS.alsoFrom(g.line, bodyName(g.body), g.side, you))] };
  };
  const ex = explain();
  const whoOf = (m: Mark) => (m.a && m.b ? `${CHARTS.sideNames[0]} and ${CHARTS.sideNames[1].toLowerCase()}` : m.a ? CHARTS.sideNames[0] : CHARTS.sideNames[1]);
  const groups = home
    ? centerChips({
        home,
        picked,
        gates: person.centers
          .find((c) => c.center === home)!
          .gates.map((g) => ({ gate: g, theme: person.gates.find((x) => x.gate === g)!.theme, tone: marks[g].a && marks[g].b ? ("ab" as const) : marks[g].a ? ("a" as const) : ("b" as const), who: whoOf(marks[g]) })),
        channels: person.channels.filter((c) => c.centers.includes(home)).map((c) => ({ id: c.id, title: c.title })),
      })
    : [];

  const row = (g: GateFact | undefined) =>
    g ? (
      <button
        type="button"
        className={`lv-act ${samePick(picked, { kind: "gate", gate: g.gate }) ? "lv-act-on" : ""}`}
        aria-pressed={samePick(picked, { kind: "gate", gate: g.gate })}
        aria-label={`${bodyName(g.body)}: gate ${g.gate}, line ${g.line}, ${g.theme}`}
        onClick={() => pickAndShow({ kind: "gate", gate: g.gate }, pick)}
      >
        <span className="lv-act-glyph" aria-hidden="true">
          {GLYPH[g.body]}
          {"︎"}
        </span>
        <span>
          {g.gate}.{g.line}
        </span>
      </button>
    ) : null;

  const p = person.profile;
  return (
    <div className="lv-person" data-chart>
      <div className="lv-head">
        <LinesGlyph lines={[p.lines[0].line, p.lines[1].line]} />
        <div className="min-w-0">
          <p className="lv-eyebrow">{CHARTS.profileEyebrow(p.code)}</p>
          <p className="wr-hand lv-profile-names">
            {p.lines[0].hd} {CHARTS.over} {p.lines[1].hd}
          </p>
          <p className="lv-hint">
            {CHARTS.gkProfile(p.lines[0].gk, p.lines[1].gk)}
            {note ? ` · ${note}` : ""}
          </p>
          <p className="lv-hint">{CHARTS.profileWhat}</p>
        </div>
      </div>

      <div className="lv-card lv-type">
        <p className="lv-type-line">{person.typeAbout}</p>
        <dl className="lv-dl">
          <div>
            <dt>{CHARTS.strategy}</dt>
            <dd>
              <strong>{person.strategy}.</strong> {person.strategyLine}
            </dd>
          </div>
          <div>
            <dt>{CHARTS.authority}</dt>
            <dd>
              <strong>{person.authorityName}.</strong> {person.authorityLine}
            </dd>
          </div>
        </dl>
      </div>

      <section aria-label={CHARTS.graphTitle(you, person.name)}>
        <h4 className="lv-h">{CHARTS.graphTitle(you, person.name)}</h4>
        <p className="lv-hint">{CHARTS.graphLead}</p>
        <div className="lv-graph-wrap">
          <Bodygraph
            mode="one"
            marks={marks}
            centers={centers}
            channels={person.channels.map((c) => ({ id: c.id }))}
            picked={picked}
            home={home}
            onPick={(p) => pickAndShow(p, pick)}
            names={[CHARTS.sideNames[0], CHARTS.sideNames[1]]}
            centerLabel={(c) => `${CENTER_NAMES[c]} center, ${centers[c] === "defined" ? "defined" : "open"} in ${you ? "you" : person.name}`}
            title={CHARTS.graphTitle(you, person.name)}
          />
          <ExplainPanel title={ex.title} text={ex.text} groups={groups} picked={picked} onPick={pick} colours={COLOURS.one} />
        </div>
        <details className="lv-details">
          <summary>{CHARTS.activations}</summary>
          <p className="lv-hint">{CHARTS.activationsLead}</p>
          <div className="lv-acts" role="table" aria-label={CHARTS.activations}>
            <div role="row" className="lv-acts-row lv-acts-headrow">
              <span role="columnheader" className="lv-acts-design">
                {CHARTS.sideNames[1]}
              </span>
              <span role="columnheader" />
              <span role="columnheader" className="lv-acts-person">
                {CHARTS.sideNames[0]}
              </span>
            </div>
            {BODIES.map((b) => (
              <div role="row" key={b} className="lv-acts-row">
                <span role="cell">{row(person.gates.find((g) => g.side === "design" && g.body === b))}</span>
                <span role="rowheader" className="lv-acts-body">
                  {bodyName(b)}
                </span>
                <span role="cell">{row(person.gates.find((g) => g.side === "personality" && g.body === b))}</span>
              </div>
            ))}
          </div>
        </details>
      </section>

      <section aria-label={CHARTS.profileTitle}>
        <h4 className="lv-h">{CHARTS.profileTitle}</h4>
        <p className="lv-hint">{p.about}</p>
        <div className="lv-grid2">
          {p.lines.map((l, i) => (
            <FlipCard
              key={i}
              label={`${CHARTS.lineName(l.line, l.hd)}, ${CHARTS.gkName(l.gk)}. ${CHARTS.turn}`}
              front={
                <span className="lv-stack">
                  <span className="lv-eyebrow">{i === 0 ? CHARTS.firstLine : CHARTS.secondLine}</span>
                  <span className="lv-key">{l.line}</span>
                  <BothNames l={l} />
                </span>
              }
              back={
                <span className="lv-stack">
                  <span className="lv-sphere-name">{l.hd}</span>
                  <span className="lv-about">{l.about}</span>
                </span>
              }
            />
          ))}
        </div>
      </section>

      <section aria-label={CHARTS.activation}>
        <h4 className="lv-h">{CHARTS.activation}</h4>
        <div className="lv-grid2">
          {person.spheres.filter((s) => s.sequence === "activation").map((s) => (
            <SphereCard key={s.sphere} s={s} />
          ))}
        </div>
      </section>

      <details className="lv-details">
        <summary>{CHARTS.venus}</summary>
        <p className="lv-hint">{CHARTS.venusLead}</p>
        <div className="lv-grid2">
          {person.spheres.filter((s) => s.sequence === "venus").map((s) => (
            <SphereCard key={s.sphere} s={s} />
          ))}
        </div>
      </details>

      <details className="lv-details">
        <summary>{CHARTS.pearl}</summary>
        <p className="lv-hint">{CHARTS.pearlLead}</p>
        <div className="lv-grid2">
          {person.spheres.filter((s) => s.sequence === "pearl").map((s) => (
            <SphereCard key={s.sphere} s={s} />
          ))}
        </div>
      </details>
      {children}
    </div>
  );
}
