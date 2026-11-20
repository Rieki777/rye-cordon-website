// The review room (M1 1.7):
//   /review                  the orders with pieces to review
//   /review/<order>          the feed on a phone, the board at 900 px and up (a toggle either way)
//   /review/<order>/<piece>  one piece in the player
// Signed in by the drop page's session; without one, the page says to send /review.
import { useCallback, useEffect, useState } from "react";
import { ApiError } from "../lib/api.ts";
import { Button } from "../ui/index.tsx";
import { Board } from "./Board.tsx";
import { FeedbackButton } from "./FeedbackButton.tsx";
import { Feed } from "./Feed.tsx";
import { PieceChips } from "./PiecePanel.tsx";
import { Player } from "./Player.tsx";
import { loadOrder, loadOrders, loadPiece } from "./room-api.ts";
import type { Choice, Counts, OrderListView, OrderReviewView, PieceView } from "./types.ts";
import "./review.css";

const WIDE = "(min-width: 900px)";
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** "3 pieces ready, 2 passed QC, 1 flagged, 1 needs a Redo, 1 failed, 2 still making" (a failed piece is never still making). */
export function countsLine(c: Counts): string {
  return [
    `${plural(c.ready, "piece")} ready, ${c.passedQc} passed QC, ${c.flagged} flagged`,
    c.needsRedo ? `${c.needsRedo} ${c.needsRedo === 1 ? "needs" : "need"} a Redo` : null,
    c.failed ? `${c.failed} failed` : null,
    c.making ? `${c.making} still making` : null,
  ]
    .filter(Boolean)
    .join(", ");
}

function useWide(): boolean {
  const query = () => (typeof matchMedia === "function" ? matchMedia(WIDE) : null);
  const [wide, setWide] = useState(() => query()?.matches ?? false);
  useEffect(() => {
    const q = query();
    if (!q) return;
    const on = () => setWide(q.matches);
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return wide;
}

function Problem({ err }: { err: unknown }) {
  if (err instanceof ApiError && err.status === 401) {
    return <p className="rr-empty">You're signed out. Send /review to the bot for a new link, and open it in Safari.</p>;
  }
  return <p className="rr-error">{err instanceof Error ? err.message : String(err)}</p>;
}

function Toast({ text }: { text: string | null }) {
  return text ? (
    <div className="rr-toast" role="status">
      {text}
    </div>
  ) : null;
}

function useToast(): [string | null, (m: string) => void] {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    if (!text) return;
    const t = setTimeout(() => setText(null), 3500);
    return () => clearTimeout(t);
  }, [text]);
  return [text, setText];
}

function Orders() {
  const [data, setData] = useState<OrderListView | null>(null);
  const [err, setErr] = useState<unknown>(null);
  useEffect(() => {
    loadOrders().then(setData, setErr);
  }, []);
  return (
    <main className="rr-page">
      <header className="rr-top">
        <h1>Review room</h1>
        <div className="rr-push">
          <FeedbackButton />
        </div>
      </header>
      {err ? <Problem err={err} /> : null}
      {data && data.orders.length === 0 ? <p className="rr-empty">Nothing to review. New pieces show up here, and the bot sends a card.</p> : null}
      <ul className="rr-orders">
        {data?.orders.map((o) => (
          <li key={o.id}>
            <a href={`/review/${o.id}`}>
              <strong>Order {o.seq}</strong> <span className="rr-faint">{o.status.replace("_", " ")}</span>
              <span>{countsLine(o.counts)}</span>
            </a>
          </li>
        ))}
      </ul>
    </main>
  );
}

function OrderRoom({ orderId }: { orderId: string }) {
  const wide = useWide();
  const [view, setView] = useState<"auto" | "feed" | "board">("auto");
  const [room, setRoom] = useState<OrderReviewView | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [toast, say] = useToast();
  const reload = useCallback(() => {
    loadOrder(orderId).then(
      (r) => {
        setRoom(r);
        setErr(null);
      },
      setErr,
    );
  }, [orderId]);
  useEffect(reload, [reload]);
  // Presigned media lasts 4 hours: a page left open gets fresh links before then.
  useEffect(() => {
    const t = setInterval(reload, 60 * 60_000);
    return () => clearInterval(t);
  }, [reload]);
  const setChoice = useCallback((id: string, c: Choice) => setChoices((all) => ({ ...all, [id]: c })), []);
  const board = view === "board" || (view === "auto" && wide);

  return (
    <main className={`rr-page${board ? " rr-page-wide" : ""}`}>
      <header className="rr-top">
        <a className="rr-link" href="/review">
          Review room
        </a>
        <h1>{room ? `Order ${room.order.seq}` : "Order"}</h1>
        {room ? (
          <span className="rr-faint">{countsLine(room.counts)}</span>
        ) : null}
        <div className="rr-row rr-push">
          <Button onClick={() => setView(board ? "feed" : "board")}>{board ? "Feed" : "Board"}</Button>
          <FeedbackButton {...(room ? { lane: room.order.lane } : {})} />
        </div>
      </header>
      {err ? <Problem err={err} /> : null}
      {room ? (
        board ? (
          <Board room={room} choices={choices} setChoice={setChoice} onChanged={reload} say={say} />
        ) : (
          <Feed pieces={room.pieces} choices={choices} setChoice={setChoice} onChanged={reload} say={say} />
        )
      ) : null}
      <Toast text={toast} />
    </main>
  );
}

function PieceRoom({ orderId, pieceId }: { orderId: string; pieceId: string }) {
  const [piece, setPiece] = useState<PieceView | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const reload = useCallback(() => {
    loadPiece(pieceId).then((r) => setPiece(r.piece), setErr);
  }, [pieceId]);
  useEffect(reload, [reload]);
  return (
    <main className="rr-page">
      <header className="rr-top">
        <a className="rr-link" href={`/review/${orderId}`}>
          Back to the order
        </a>
        <h1>{piece ? `${piece.n}. ${piece.title}` : "Piece"}</h1>
        <div className="rr-push">
          <FeedbackButton {...(piece ? { lane: piece.lane } : {})} />
        </div>
      </header>
      {err ? <Problem err={err} /> : null}
      {piece ? (
        <>
          <PieceChips piece={piece} />
          <Player piece={piece} onChanged={reload} keys />
        </>
      ) : null}
    </main>
  );
}

export function Review({ path }: { path: string }) {
  const [, , orderId, pieceId] = path.split("/").map((s) => decodeURIComponent(s));
  return (
    <div className="rr">
      {orderId && pieceId ? <PieceRoom orderId={orderId} pieceId={pieceId} /> : orderId ? <OrderRoom orderId={orderId} /> : <Orders />}
    </div>
  );
}
