/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The two of you (lane 6a): the six lines and who brings each, the bodygraph of
 * both charts laid together, and every finding in plain words, grouped as
 * where you complete each other, what each brings, familiar ground, and what
 * is still open. Tapping a finding shows it on the drawing. Everything said
 * comes from shared/wedding/love/facts.ts (`pairFacts`).
 */

import { CENTER_NAMES, centerOf, type Center } from "@shared/wedding/love/geneKeys";
import type { Finding, TogetherFacts } from "@shared/wedding/love/facts";
import { CHARTS } from "@shared/wedding/love/copy";
import { Bodygraph, COLOURS, ExplainPanel, centerChips, pickAndShow, useGraphPick, type CenterState, type Mark, type Pick } from "./Bodygraph";
import { FlipCard } from "./Person";

const GROUPS: { id: string; kinds: Finding["kind"][] }[] = [
  { id: "complete", kinds: ["completed", "together-center"] },
  { id: "bring", kinds: ["whole", "compromise", "carried-center"] },
  { id: "familiar", kinds: ["shared"] },
  { id: "open", kinds: ["open-both"] },
];

function pickOf(f: Finding): Pick | null {
  if (f.key.startsWith("channel-")) return { kind: "channel", id: f.key.slice(8) };
  if (f.key.startsWith("center-")) return { kind: "center", center: f.key.slice(7) as Center };
  return null;
}

export function TogetherView({ t, theirName }: { t: TogetherFacts; theirName: string }) {
  const { picked, home, pick } = useGraphPick();
  const marks: Record<number, Mark> = {};
  for (const g of t.gates) marks[g.gate] = { a: g.you, b: g.them };
  const centers = Object.fromEntries(t.centers.map((c) => [c.center, c.state])) as Record<Center, CenterState>;
  const whose = (c: Center) => CHARTS.pairCenterState(t.centers.find((x) => x.center === c)!.state, theirName);

  const explain = (): { title: string; text: string } => {
    if (!picked) return { title: CHARTS.tapTitle, text: CHARTS.tapPairLead(theirName) };
    if (picked.kind === "center") {
      const c = t.centers.find((x) => x.center === picked.center)!;
      return { title: CHARTS.pairCenterTitle(c.name, whose(c.center)), text: c.about };
    }
    if (picked.kind === "channel") {
      const c = t.channels.find((x) => x.id === picked.id)!;
      return { title: CHARTS.channelTitle(c.gates[0], c.gates[1], c.title), text: c.text };
    }
    const g = t.gates.find((x) => x.gate === picked.gate)!;
    return { title: CHARTS.gateTitle(g.gate, g.theme), text: g.about };
  };
  const ex = explain();
  const groups = home
    ? centerChips({
        home,
        picked,
        gates: t.gates
          .filter((g) => centerOf(g.gate) === home)
          .map((g) => ({ gate: g.gate, theme: g.theme, tone: g.you && g.them ? ("ab" as const) : g.you ? ("a" as const) : ("b" as const), who: g.you && g.them ? "both of you" : g.you ? "you" : theirName })),
        channels: t.channels.filter((c) => c.centers.includes(home)).map((c) => ({ id: c.id, title: c.title, note: c.kind === "completed" ? "made together" : undefined })),
      })
    : [];

  const show = (p: Pick) => {
    pick(p);
    document.getElementById("love-pair-graph")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };

  return (
    <div className="lv-together" data-love-pair>
      <p className="lv-lead">{CHARTS.pairHeld(t.held.length)} {t.open.length ? CHARTS.pairOpenLines(t.open) : CHARTS.pairAllHeld}</p>

      <section aria-label={CHARTS.linesTitle}>
        <h4 className="lv-h">{CHARTS.linesTitle}</h4>
        <p className="lv-hint">{CHARTS.linesLead}</p>
        <ol className="lv-lines">
          {[...t.lines].reverse().map((l) => (
            <li key={l.line} data-line={l.line} data-state={l.state}>
              <FlipCard
                className={`lv-line lv-line-${l.state}`}
                label={`${CHARTS.lineName(l.line, l.hd)}, ${CHARTS.gkName(l.gk)}: ${CHARTS.lineState(l.state, theirName)}. ${CHARTS.turn}`}
                front={
                  <span className="lv-line-front">
                    <span className={`lv-bar lv-bar-${l.state}`} aria-hidden="true" />
                    <span className="lv-line-names">
                      <span className="lv-hd">{CHARTS.lineName(l.line, l.hd)}</span>
                      <span className="lv-gk">{CHARTS.gkName(l.gk)}</span>
                    </span>
                    <span className={`lv-chip lv-chip-${l.state}`}>{CHARTS.lineState(l.state, theirName)}</span>
                  </span>
                }
                back={<span className="lv-about">{l.text}</span>}
              />
            </li>
          ))}
        </ol>
      </section>

      <section aria-label={CHARTS.pairGraphTitle}>
        <h4 className="lv-h">{CHARTS.pairGraphTitle}</h4>
        <p className="lv-hint">{CHARTS.pairGraphLead(theirName)}</p>
        <div className="lv-graph-wrap" id="love-pair-graph">
          <Bodygraph
            mode="pair"
            marks={marks}
            centers={centers}
            channels={t.channels.map((c) => ({ id: c.id, together: c.kind === "completed" }))}
            picked={picked}
            home={home}
            onPick={(p) => pickAndShow(p, pick)}
            names={[CHARTS.whose.mine, theirName]}
            centerLabel={(c) => `${CENTER_NAMES[c]} center, ${whose(c)}`}
            title={CHARTS.pairGraphTitle}
          />
          <ExplainPanel title={ex.title} text={[ex.text]} groups={groups} picked={picked} onPick={pick} colours={COLOURS.pair} />
        </div>
      </section>

      {GROUPS.map((g) => {
        const fs = t.findings.filter((f) => g.kinds.includes(f.kind));
        return (
          <section key={g.id} aria-label={CHARTS.groups[g.id as keyof typeof CHARTS.groups]} data-findings={g.id}>
            <h4 className="lv-h">{CHARTS.groups[g.id as keyof typeof CHARTS.groups]}</h4>
            {fs.length ? (
              <ul className="lv-findings">
                {fs.map((f) => {
                  const p = pickOf(f);
                  return (
                    <li key={f.key} className="lv-card lv-finding" data-finding={f.kind}>
                      <p className="m-0">{f.text}</p>
                      {p ? (
                        <button type="button" className="lv-link" onClick={() => show(p)}>
                          {CHARTS.showMe}
                        </button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="lv-hint">{CHARTS.groupsNone[g.id as keyof typeof CHARTS.groupsNone]}</p>
            )}
          </section>
        );
      })}
      <p className="lv-hint">{t.findings.find((f) => f.kind === "type")?.text}</p>
    </div>
  );
}
