// The order sheet (QA M6): /order/14, phone first. The plan's pieces in
// plain words (lane, series, platforms, length, intent), the estimate, the
// questions, and Approve, Edit (with a note) and Kill, through the same G0
// gate the Telegram card's buttons decide (app/web/order-sheet.ts). The
// brief check, fills and tier A notes are here, behind each piece's Details.
import { useCallback, useEffect, useState } from "react";
import { ApiError, api } from "../lib/api.ts";
import { KILL_PROMPT } from "../review/NoteSheet.tsx";
import { Button, Sheet } from "../ui/index.tsx";
import "../review/review.css";

type Fill = { kind: string; show: string };
type Piece = {
  n: number;
  lane: string;
  series: string | null;
  format: "short" | "longform" | "explainer" | "episode";
  intent: string;
  count: number;
  platforms: string[];
  sources: { source_id: string }[];
  status: "planned" | "dropped";
  deferred: string[];
  tier_a_only?: boolean;
  check: { turn: string; payoff: string; moment: string; motif: string };
  fills?: Fill[];
};
type Shoot = { n: number; lane: string; series: string | null; intent: string; say: string; angle: string; phone: string; place: string; length_sec: number };
type Plan = { version: number; mode?: "pieces" | "director"; pieces: Piece[]; shoot_list?: Shoot[]; questions: (string | Question)[]; deferred?: string[] };
/** G4: a question the planner couldn't settle, with its choices (plain text in plans saved before). */
type Question = { question: string; options: string[] };
const asQuestion = (q: string | Question): Question => (typeof q === "string" ? { question: q, options: [] } : q);
export type SheetView = {
  order: { id: string; seq: number; lane: string; laneLabel: string; status: string };
  plan: Plan | null;
  gate: { id: string; version: number; status: string } | null;
  summary: { pieces: number; line: string } | null;
  /** Every held-back ask on one line, with when each lands. */
  notYet?: string | null;
  videos: Record<string, number>;
  labels: { platforms: Record<string, string>; lengths: Record<string, string>; groups: Record<string, string> };
};

const FORMAT: Record<Piece["format"], [string, string]> = {
  short: ["Short", "shorts"],
  longform: ["Long-form piece", "long-form pieces"],
  explainer: ["Explainer", "explainers"],
  episode: ["Episode", "episodes"],
};

function PieceCard({ p, view }: { p: Piece; view: SheetView }) {
  const [one, many] = FORMAT[p.format];
  const what = p.count > 1 ? `${p.count} ${many}` : one;
  const videos = p.sources.map((s) => view.videos[s.source_id]).filter((n): n is number => n !== undefined);
  return (
    <li className={`os-piece${p.status === "dropped" ? " os-dropped" : ""}`}>
      <div className="rr-row rr-space">
        <strong>
          {p.n}. {what}, {view.labels.lengths[p.n] ?? ""}
        </strong>
        {p.status === "dropped" ? <span className="rr-faint">dropped</span> : null}
      </div>
      <p>{p.intent}</p>
      <p className="rr-faint">
        For {p.platforms.map((x) => view.labels.platforms[x] ?? x).join(", ")}
        {videos.length ? `. From video${videos.length > 1 ? "s" : ""} ${videos.join(", ")}` : ""}
      </p>
      {p.status === "planned" ? (
        <details className="rr-details">
          <summary>Details</summary>
          <dl className="os-check">
            <dt>Turn</dt>
            <dd>{p.check.turn}</dd>
            <dt>Payoff</dt>
            <dd>{p.check.payoff}</dd>
            <dt>Moment</dt>
            <dd>{p.check.moment}</dd>
            <dt>Motif</dt>
            <dd>{p.check.motif}</dd>
            {p.fills?.length ? (
              <>
                <dt>Fills</dt>
                <dd>{p.fills.map((f) => `${f.kind.replace(/_/g, " ")}: ${f.show}`).join("; ")}</dd>
              </>
            ) : null}
            {p.tier_a_only ? (
              <>
                <dt>Voice</dt>
                <dd>No paid voice cleanup on this one: the lane's budget for the month is short.</dd>
              </>
            ) : null}
          </dl>
        </details>
      ) : null}
    </li>
  );
}

function groupsOf<T extends { lane: string; series: string | null }>(items: T[], labels: SheetView["labels"]): [string, T[]][] {
  const out: [string, T[]][] = [];
  for (const it of items) {
    const label = labels.groups[`${it.lane}|${it.series ?? ""}`] ?? it.lane;
    const last = out.at(-1);
    if (last && last[0] === label) last[1].push(it);
    else out.push([label, [it]]);
  }
  return out;
}

export function OrderSheet({ seq }: { seq: string }) {
  const [view, setView] = useState<SheetView | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [sheet, setSheet] = useState<"edit" | "kill" | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const load = useCallback(() => {
    api<SheetView>(`/api/order-sheet/${encodeURIComponent(seq)}`).then(setView, setErr);
  }, [seq]);
  useEffect(load, [load]);

  const decide = async (decision: "approve" | "edit" | "kill", words: string | null) => {
    if (!view?.plan || !view.gate) return;
    setBusy(true);
    setErr(null);
    try {
      await api(`/api/order-sheet/${encodeURIComponent(seq)}/decide`, {
        method: "POST",
        body: { decision, gateVersion: view.gate.version, planVersion: view.plan.version, ...(words ? { note: words } : {}) },
      });
      setSaid(
        decision === "approve"
          ? "Approved. The pieces are being made; Telegram says when they're ready to review."
          : decision === "edit"
            ? "Sent. A new plan comes in Telegram and here in a few minutes."
            : "Killed. Nothing more is made for this order.",
      );
      setSheet(null);
      setNote("");
      load();
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };

  if (err instanceof ApiError && err.status === 401) {
    return (
      <div className="rr">
        <main className="rr-page">
          <p className="rr-empty">You're signed out. Send /order {seq} to the bot for a new link, and open it in Safari.</p>
        </main>
      </div>
    );
  }
  const plan = view?.plan ?? null;
  const open = view?.gate?.status === "open" && view.order.status === "plan_review";
  const director = plan?.mode === "director";
  return (
    <div className="rr">
      <main className="rr-page os-page">
        <header className="rr-top">
          <a className="rr-link" href="/review">
            Review room
          </a>
          <h1>Order {seq}</h1>
          {view ? <span className="rr-faint">{view.order.laneLabel} · {view.order.status.replace(/_/g, " ")}</span> : null}
        </header>
        {err ? <p className="rr-error" role="alert">{err instanceof Error ? err.message : String(err)}</p> : null}
        {said ? <p className="rr-blocked os-said" role="status">{said}</p> : null}
        {view && !plan ? <p className="rr-empty">No plan yet. It comes in Telegram in about 15 minutes after the drop.</p> : null}
        {plan && view ? (
          <>
            {view.summary ? <p className="os-summary">{view.summary.line}</p> : null}
            {plan.questions.length ? (
              <section>
                <h3>Questions</h3>
                <ul className="os-list">
                  {plan.questions.map(asQuestion).map((q) => (
                    <li key={q.question}>
                      {q.question}
                      {q.options.length ? <span className="rr-faint"> Choices: {q.options.join(", ")}.</span> : null}
                    </li>
                  ))}
                </ul>
                <p className="rr-faint">Tap a choice under the plan card in Telegram, or answer with Edit.</p>
              </section>
            ) : null}
            {director ? (
              <section>
                <h3>Film these first</h3>
                <ul className="os-list">
                  {(plan.shoot_list ?? []).map((s) => (
                    <li key={s.n} className="os-piece">
                      <strong>
                        {s.n}. "{s.say}"
                      </strong>
                      <p className="rr-faint">
                        {s.angle}, {s.phone}, {s.place}, about {Math.round(s.length_sec)} s. For: {s.intent}
                      </p>
                    </li>
                  ))}
                </ul>
              </section>
            ) : (
              groupsOf(plan.pieces, view.labels).map(([label, list]) => (
                <section key={label}>
                  <h3>{label}</h3>
                  <ul className="os-list">
                    {list.map((p) => (
                      <PieceCard key={p.n} p={p} view={view} />
                    ))}
                  </ul>
                </section>
              ))
            )}
            {view.notYet ? <p className="rr-faint">{view.notYet}</p> : null}
            {open ? (
              <div className="rr-actions os-actions">
                <Button variant="kill" disabled={busy} onClick={() => setSheet("kill")}>
                  Kill
                </Button>
                <Button variant="redo" disabled={busy} onClick={() => setSheet("edit")}>
                  Edit
                </Button>
                <Button variant="approve" disabled={busy} onClick={() => void decide("approve", null)}>
                  {director ? "Approve shoot list" : "Approve plan"}
                </Button>
              </div>
            ) : null}
          </>
        ) : null}
        <Sheet open={sheet !== null} title={sheet === "kill" ? "Kill this order?" : "Edit: what should change?"} onClose={() => setSheet(null)}>
          {sheet === "kill" ? <p className="rr-faint">{KILL_PROMPT}</p> : null}
          <textarea
            className="rr-text"
            aria-label="Note"
            rows={4}
            maxLength={2000}
            value={note}
            placeholder={sheet === "kill" ? "Optional" : "Fewer shorts, a different hook, answers to the questions..."}
            onChange={(e) => setNote(e.target.value)}
          />
          <Button variant={sheet === "kill" ? "kill" : "redo"} disabled={busy || (sheet === "edit" && !note.trim())} onClick={() => void decide(sheet === "kill" ? "kill" : "edit", note.trim() || null)}>
            {sheet === "kill" ? (note.trim() ? "Kill" : "Kill without a why") : "Send edit"}
          </Button>
        </Sheet>
      </main>
    </div>
  );
}
