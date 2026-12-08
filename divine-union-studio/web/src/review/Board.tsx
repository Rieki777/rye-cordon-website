// The order board (M1 1.7), for a desk or a tablet: rows are pieces grouped
// by lane, columns are platforms; filters "needs me", "QC flagged" and
// "kayfabe flagged"; the focused piece plays beside it. Keys: arrow up and
// down move, A approves, R redoes, X kills; the player takes J K L, `,` `.`.
import { useEffect, useMemo, useState } from "react";
import { Button, Chip } from "../ui/index.tsx";
import { Batch } from "./Batch.tsx";
import { decisionError, pinsOf, useDecisions } from "./decisions.ts";
import { FailedPanel } from "./Failed.tsx";
import { NoteSheet } from "./NoteSheet.tsx";
import { PieceChips, PiecePanel } from "./PiecePanel.tsx";
import { Player } from "./Player.tsx";
import type { Choice, OrderReviewView, PieceView } from "./types.ts";

export type Filter = "all" | "needs" | "qc" | "kayfabe";

export function matches(p: PieceView, f: Filter): boolean {
  // A failed piece needs him too: Retry or Kill.
  if (f === "needs") return p.waiting || p.failure !== null;
  if (f === "qc") return p.qc !== null && (!p.qc.passed || p.qc.flags.length > 0);
  if (f === "kayfabe") return p.kayfabe.length > 0;
  return true;
}

const typing = (e: KeyboardEvent): boolean => {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
};

export function Board({
  room,
  choices,
  setChoice,
  onChanged,
  say,
}: {
  room: OrderReviewView;
  choices: Record<string, Choice>;
  setChoice: (id: string, c: Choice) => void;
  onChanged: () => void;
  say: (m: string) => void;
}) {
  const [filter, setFilter] = useState<Filter>("needs");
  const shown = room.pieces.filter((p) => matches(p, filter));
  const [focusId, setFocusId] = useState<string | null>(shown[0]?.id ?? null);
  // A piece that leaves the filter (decided under "needs me") hands the panel to the next one.
  const focus = shown.find((p) => p.id === focusId) ?? shown[0] ?? null;
  const [sheet, setSheet] = useState<"redo" | "kill" | null>(null);
  const [batchOpen, setBatchOpen] = useState(false);
  const decisions = useDecisions((m) => {
    say(m);
    onChanged();
  });
  const platforms = useMemo(() => {
    const seen = new Map<string, string>();
    for (const p of room.pieces) for (const pl of p.platforms) if (!seen.has(pl.platform)) seen.set(pl.platform, pl.label);
    return [...seen];
  }, [room.pieces]);
  const lanes = useMemo(() => [...new Set(shown.map((p) => p.laneLabel))], [shown]);
  const choiceOf = (p: PieceView): Choice => choices[p.id] ?? { platforms: {} };

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (typing(e) || e.metaKey || e.ctrlKey || e.altKey || sheet || batchOpen) return;
      const at = shown.findIndex((p) => p.id === focus?.id);
      const k = e.key.toLowerCase();
      if (k === "arrowdown" || k === "arrowup") {
        const next = shown[Math.min(shown.length - 1, Math.max(0, at + (k === "arrowdown" ? 1 : -1)))];
        if (next) setFocusId(next.id);
      } else if (focus?.waiting && focus.approvable && k === "a") {
        void decisions.approve(focus, choiceOf(focus)).catch((err) => {
          say(decisionError(err));
          onChanged();
        });
      } else if (focus?.waiting && k === "r") setSheet("redo");
      else if (focus?.waiting && k === "x") setSheet("kill");
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  });

  return (
    <div className="rr-board">
      <div className="rr-board-main">
        <div className="rr-row rr-wrap rr-filters" role="group" aria-label="Filters">
          {(
            [
              ["needs", `Needs me (${room.pieces.filter((p) => matches(p, "needs")).length})`],
              ["qc", `QC flagged (${room.pieces.filter((p) => matches(p, "qc")).length})`],
              ["kayfabe", `Kayfabe flagged (${room.pieces.filter((p) => matches(p, "kayfabe")).length})`],
              ["all", `All (${room.pieces.length})`],
            ] as [Filter, string][]
          ).map(([f, label]) => (
            <Button key={f} variant={filter === f ? "primary" : "ghost"} aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {label}
            </Button>
          ))}
          {room.batch.count > 0 ? (
            <Button variant="approve" className="rr-push" onClick={() => setBatchOpen(true)}>
              Approve the {room.batch.count} that passed QC with no flags
            </Button>
          ) : null}
        </div>
        <table className="rr-grid">
          <thead>
            <tr>
              <th scope="col">Piece</th>
              {platforms.map(([id, label]) => (
                <th key={id} scope="col">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          {lanes.map((lane) => (
            <tbody key={lane}>
              <tr className="rr-lane">
                <th colSpan={platforms.length + 1} scope="rowgroup">
                  {lane}
                </th>
              </tr>
              {shown
                .filter((p) => p.laneLabel === lane)
                .map((p) => (
                  <tr key={p.id} className={p.id === focus?.id ? "rr-focus" : ""} onClick={() => setFocusId(p.id)} aria-selected={p.id === focus?.id}>
                    <td>
                      <div className="rr-cell-piece">
                        {p.master?.poster ? <img src={p.master.poster} alt="" width={36} height={64} /> : <span className="rr-thumb" />}
                        <div>
                          <strong>
                            {p.n}. {p.title}
                          </strong>
                          <div className="rr-faint">
                            {p.format} · {p.status.replace("_", " ")} · ${p.spendUsd.toFixed(2)}
                          </div>
                          <PieceChips piece={p} />
                          {p.holdBack && !p.blocked ? <p className="rr-faint rr-holdback">Not in the batch: {p.holdBack}</p> : null}
                          {p.failure ? <p className="rr-error">{p.failure.text}</p> : null}
                        </div>
                      </div>
                    </td>
                    {platforms.map(([id]) => {
                      const pl = p.platforms.find((x) => x.platform === id);
                      if (!pl) return <td key={id} className="rr-faint">not made</td>;
                      const kept = choiceOf(p).platforms[id] !== false;
                      return (
                        <td key={id}>
                          <div>{pl.fields.title ?? ""}</div>
                          {kept ? null : <Chip tone="warn">off</Chip>}
                          {pl.lint.length ? <Chip tone="bad">{pl.lint[0]}</Chip> : null}
                        </td>
                      );
                    })}
                  </tr>
                ))}
            </tbody>
          ))}
        </table>
        {shown.length === 0 ? <p className="rr-empty">Nothing here with this filter.</p> : null}
      </div>
      <aside className="rr-board-side" aria-label="Focused piece">
        {focus ? (
          <>
            <div className="rr-row rr-space">
              <h2>
                {focus.n}. {focus.title}
              </h2>
              <a className="rr-link" href={`/review/${room.order.id}/${focus.id}`}>
                Open alone
              </a>
            </div>
            <Player key={`${focus.id}-v${focus.edlVersion}`} piece={focus} onChanged={onChanged} keys />
            <FailedPanel piece={focus} onChanged={onChanged} say={say} />
            {focus.waiting ? (
              <div className="rr-actions">
                <Button variant="redo" onClick={() => setSheet("redo")} disabled={focus.redoCount >= focus.maxRedos}>
                  Redo (R)
                </Button>
                <Button variant="kill" onClick={() => setSheet("kill")}>
                  Kill (X)
                </Button>
                {focus.approvable ? (
                  <Button
                    variant="approve"
                    onClick={() =>
                      void decisions.approve(focus, choiceOf(focus)).catch((err) => {
                        say(decisionError(err));
                        onChanged();
                      })
                    }
                  >
                    Approve (A)
                  </Button>
                ) : null}
              </div>
            ) : null}
            <PiecePanel piece={focus} choice={choiceOf(focus)} setChoice={(c) => setChoice(focus.id, c)} onChanged={onChanged} />
            <NoteSheet
              open={sheet !== null}
              mode={sheet ?? "redo"}
              pieceId={focus.id}
              pins={sheet === "redo" ? pinsOf(focus).length : 0}
              onClose={() => setSheet(null)}
              onSend={async (r) => {
                try {
                  if (sheet === "redo") await decisions.redo(focus, r);
                  else await decisions.kill(focus, r);
                } catch (err) {
                  onChanged();
                  throw new Error(decisionError(err));
                }
              }}
            />
          </>
        ) : (
          <p className="rr-empty">Pick a piece.</p>
        )}
      </aside>
      <Batch open={batchOpen} room={room} onClose={() => setBatchOpen(false)} onDone={(m) => { say(m); onChanged(); }} />
    </div>
  );
}
