// The phone feed (M1 1.7): one piece per screen, the master muted and
// looping with its captions; chips for QC, the critic, kayfabe and taste;
// swipe right to Approve, left to Redo with a note, a long press to pin a
// note at the frame on screen; a sheet with each platform's package and the
// hook variants. Buttons do everything the gestures do.
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Button, Sheet } from "../ui/index.tsx";
import { decisionError, pinsOf, useDecisions } from "./decisions.ts";
import { timecode } from "./frame.ts";
import { gestureOf, LONG_PRESS_MS } from "./gestures.ts";
import { FailedPanel } from "./Failed.tsx";
import { NoteSheet, type NoteMode } from "./NoteSheet.tsx";
import { PieceChips, PiecePanel } from "./PiecePanel.tsx";
import { Player } from "./Player.tsx";
import { addNote } from "./room-api.ts";
import type { Choice, PieceView } from "./types.ts";
import { useFrame } from "./useFrame.ts";

/** A swipe's Approve waits this long, with an Undo, before it is sent. */
export const UNDO_MS = 5000;

type CardProps = {
  piece: PieceView;
  choice: Choice;
  setChoice: (c: Choice) => void;
  onChanged: () => void;
  say: (m: string) => void;
};

export function FeedCard({ piece, choice, setChoice, onChanged, say }: CardProps) {
  const video = useRef<HTMLVideoElement | null>(null);
  const media = piece.master;
  const clock = useMemo(() => (media ? { fps: media.fps, frames: media.frames, startTime: media.startTime } : null), [media]);
  const { frame } = useFrame(video, clock);
  const start = useRef<{ x: number; y: number; at: number } | null>(null);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [dx, setDx] = useState(0);
  const [sheet, setSheet] = useState<NoteMode | null>(null);
  const [noteFrame, setNoteFrame] = useState(0);
  const [panel, setPanel] = useState<"package" | "player" | null>(null);
  const decisions = useDecisions((m) => {
    say(m);
    onChanged();
  });
  const can = piece.waiting;

  const approve = async () => {
    try {
      await decisions.approve(piece, choice);
    } catch (err) {
      say(decisionError(err));
      onChanged();
    }
  };
  // A swipe right waits UNDO_MS before its Approve is sent, with an Undo (QA 10): a swipe is easy to make by mistake.
  const [pending, setPending] = useState(false);
  const pendingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const approveRef = useRef(approve);
  approveRef.current = approve;
  const swipeApprove = () => {
    if (pendingTimer.current) return;
    setPending(true);
    pendingTimer.current = setTimeout(() => {
      pendingTimer.current = null;
      setPending(false);
      void approveRef.current();
    }, UNDO_MS);
  };
  const undo = () => {
    if (pendingTimer.current) clearTimeout(pendingTimer.current);
    pendingTimer.current = null;
    setPending(false);
  };
  // Leaving the card with an Approve waiting sends it: the swipe was his call.
  useEffect(
    () => () => {
      if (pendingTimer.current) {
        clearTimeout(pendingTimer.current);
        pendingTimer.current = null;
        void approveRef.current();
      }
    },
    [],
  );
  const openNote = () => {
    setNoteFrame(frame);
    video.current?.pause();
    setSheet("frame");
  };

  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!can) return;
    start.current = { x: e.clientX, y: e.clientY, at: Date.now() };
    pressTimer.current = setTimeout(() => {
      // Held still long enough: the note opens while the finger is still down.
      if (start.current) {
        start.current = null;
        openNote();
      }
    }, LONG_PRESS_MS);
  };
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!start.current) return;
    const d = e.clientX - start.current.x;
    if (Math.abs(d) > 10 && pressTimer.current) {
      clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
    setDx(d);
  };
  const up = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pressTimer.current) clearTimeout(pressTimer.current);
    pressTimer.current = null;
    const s = start.current;
    start.current = null;
    setDx(0);
    if (!s) return;
    const g = gestureOf({ dx: e.clientX - s.x, dy: e.clientY - s.y, ms: Date.now() - s.at });
    if (g === "approve") {
      if (piece.approvable) swipeApprove();
    }
    else if (g === "redo") setSheet("redo");
    else if (g === "note") openNote();
  };

  return (
    <article className="rr-card" aria-label={`Piece ${piece.n}: ${piece.title}`}>
      <div
        className="rr-swipe"
        data-testid={`swipe-${piece.id}`}
        style={{ transform: dx ? `translateX(${dx}px) rotate(${dx / 40}deg)` : undefined }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => {
          start.current = null;
          setDx(0);
        }}
      >
        {media ? (
          <video
            ref={video}
            src={media.url}
            poster={media.poster ?? undefined}
            muted
            loop
            autoPlay
            playsInline
            preload="metadata"
            crossOrigin={media.captions ? "anonymous" : undefined}
            aria-label={`${piece.title}, muted`}
          >
            {media.captions ? <track kind="captions" src={media.captions} default label="Captions" /> : null}
          </video>
        ) : (
          <div className="rr-empty">No video yet</div>
        )}
        {pending ? (
          <div className="rr-undo" role="status">
            <span>Approving in 5 seconds</span>
            <Button variant="primary" onClick={undo} onPointerDown={(e) => e.stopPropagation()}>
              Undo
            </Button>
          </div>
        ) : null}
        {dx > 40 && piece.approvable ? <div className="rr-hint rr-hint-approve">Approve</div> : dx < -40 ? <div className="rr-hint rr-hint-redo">Redo</div> : null}
      </div>
      <div className="rr-card-foot">
        <div className="rr-row rr-space">
          <h2>
            {piece.n}. {piece.title}
          </h2>
          <span className="rr-faint">
            {piece.laneLabel} · {piece.status.replace("_", " ")}
          </span>
        </div>
        <PieceChips piece={piece} />
        {piece.holdBack && can && !piece.blocked ? <p className="rr-faint">Not in the batch: {piece.holdBack}</p> : null}
        {piece.failure ? (
          <FailedPanel piece={piece} onChanged={onChanged} say={say} />
        ) : can ? (
          <div className="rr-actions">
            <Button variant="redo" onClick={() => setSheet("redo")} disabled={piece.redoCount >= piece.maxRedos} aria-label="Redo">
              Redo
            </Button>
            <Button variant="kill" onClick={() => setSheet("kill")} aria-label="Kill">
              Kill
            </Button>
            <Button onClick={openNote} aria-label="Note at this frame">
              Note
            </Button>
            <Button onClick={() => setPanel("package")}>Package</Button>
            {piece.approvable ? (
              <Button
                variant="approve"
                onClick={() => {
                  undo();
                  void approve();
                }}
                aria-label="Approve"
              >
                Approve
              </Button>
            ) : null}
          </div>
        ) : (
          <div className="rr-actions">
            <Button onClick={() => setPanel("player")}>Notes and frames</Button>
            {piece.status === "approved" && piece.platforms.length ? <Button onClick={() => setPanel("package")}>Package and download</Button> : null}
          </div>
        )}
      </div>

      <NoteSheet
        open={sheet !== null}
        mode={sheet ?? "frame"}
        pieceId={piece.id}
        pins={sheet === "redo" ? pinsOf(piece).length : 0}
        {...(sheet === "frame" && media ? { where: `At ${timecode(noteFrame, media.fps)} (frame ${noteFrame})` } : {})}
        onClose={() => setSheet(null)}
        onSend={async (r) => {
          try {
            if (sheet === "redo") await decisions.redo(piece, r);
            else if (sheet === "kill") await decisions.kill(piece, r);
            else if (media) {
              await addNote(piece.id, { edlVersion: piece.edlVersion, renderId: media.renderId, frameIn: noteFrame, fps: media.fps, ...(r.voice ? { voice: r.voice } : { text: r.text }) });
              say(`Note saved at frame ${noteFrame}`);
              onChanged();
            }
          } catch (err) {
            onChanged();
            throw new Error(decisionError(err));
          }
        }}
      />
      <Sheet open={panel === "package"} title={`Package: ${piece.title}`} onClose={() => setPanel(null)}>
        <PiecePanel piece={piece} choice={choice} setChoice={setChoice} onChanged={onChanged} />
      </Sheet>
      <Sheet open={panel === "player"} title={piece.title} onClose={() => setPanel(null)}>
        <Player piece={piece} onChanged={onChanged} />
      </Sheet>
    </article>
  );
}

export function Feed({ pieces, choices, setChoice, onChanged, say }: { pieces: PieceView[]; choices: Record<string, Choice>; setChoice: (id: string, c: Choice) => void; onChanged: () => void; say: (m: string) => void }) {
  const waiting = pieces.filter((p) => p.waiting);
  const rest = pieces.filter((p) => !p.waiting);
  const ordered = [...waiting, ...rest];
  return (
    <div className="rr-feed" aria-label="Feed">
      {ordered.map((p) => (
        <FeedCard key={`${p.id}-v${p.edlVersion}`} piece={p} choice={choices[p.id] ?? { platforms: {} }} setChoice={(c) => setChoice(p.id, c)} onChanged={onChanged} say={say} />
      ))}
      {ordered.length === 0 ? <p className="rr-empty">No pieces in this order yet.</p> : null}
    </div>
  );
}
