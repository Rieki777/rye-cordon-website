// The player (M1 1.7): frame step, in and out, a box drawn on the frame,
// threaded notes, the planned fills on the timeline, and the EDL version
// switcher. Keys when it has them: , and . a frame, J back a second, K
// play or pause, L play, I and O set the range.
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Button, Chip } from "../ui/index.tsx";
import { fraction, timecode } from "./frame.ts";
import { addNote } from "./room-api.ts";
import type { FillView, MediaView, NoteView, PieceView, Shape } from "./types.ts";
import { useFrame } from "./useFrame.ts";

export type RenderChoice = { id: string; label: string; media: MediaView };

/** Every render of the piece the player can show: the master, its hooks, each platform's variant. */
export function rendersOf(p: PieceView): RenderChoice[] {
  const out: RenderChoice[] = [];
  if (p.master) out.push({ id: p.master.renderId, label: "Master", media: p.master });
  for (const h of p.hooks) if (h.media.renderId !== p.master?.renderId) out.push({ id: h.media.renderId, label: h.label, media: h.media });
  for (const pl of p.platforms) if (pl.media) out.push({ id: pl.media.renderId, label: `${pl.label} variant`, media: pl.media });
  return out;
}

const typing = (e: KeyboardEvent): boolean => {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
};

export function whereOf(n: Pick<NoteView, "frameIn" | "frameOut" | "fps">): string {
  if (n.frameIn === null || !n.fps) return "Whole piece";
  if (n.frameOut === null || n.frameOut === n.frameIn) return `${timecode(n.frameIn, n.fps)} (frame ${n.frameIn})`;
  return `${timecode(n.frameIn, n.fps)} to ${timecode(n.frameOut, n.fps)} (frames ${n.frameIn} to ${n.frameOut})`;
}

function FillPanel({ piece, fill, onDone }: { piece: PieceView; fill: FillView; onDone: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async (action: "keep" | "drop" | "note") => {
    setBusy(true);
    try {
      await addNote(piece.id, { edlVersion: piece.edlVersion, fill: { id: fill.id, action }, text: text.trim() || null });
      onDone();
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="rr-fill-panel" role="group" aria-label={`Planned fill ${fill.id}`}>
      <p>
        <Chip tone="info">{fill.kind}</Chip> <strong>{fill.show}</strong>
      </p>
      <p className="rr-faint">
        Why: {fill.why}. From: {fill.sources.join(" or ").replace(/_/g, " ")}. Planned, not rendered yet{fill.state ? `; you said ${fill.state}` : ""}.
      </p>
      <textarea className="rr-text" aria-label="Note on this fill" rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="Optional words" />
      <div className="rr-row">
        <Button variant="approve" disabled={busy} onClick={() => void send("keep")}>
          Keep
        </Button>
        <Button variant="redo" disabled={busy} onClick={() => void send("drop")}>
          Drop
        </Button>
        <Button disabled={busy || !text.trim()} onClick={() => void send("note")}>
          Note it
        </Button>
      </div>
    </div>
  );
}

export function Player({ piece, onChanged, keys = false }: { piece: PieceView; onChanged: () => void; keys?: boolean }) {
  const renders = useMemo(() => rendersOf(piece), [piece]);
  const [renderId, setRenderId] = useState(renders[0]?.id ?? "");
  const render = renders.find((r) => r.id === renderId) ?? renders[0] ?? null;
  const media = render?.media ?? null;
  const clock = useMemo(() => (media ? { fps: media.fps, frames: media.frames, startTime: media.startTime } : null), [media]);
  const video = useRef<HTMLVideoElement | null>(null);
  const { frame, seek, step } = useFrame(video, clock);
  const [range, setRange] = useState<{ in: number | null; out: number | null }>({ in: null, out: null });
  const [drawing, setDrawing] = useState(false);
  const [shape, setShape] = useState<Shape | null>(null);
  const drawStart = useRef<{ x: number; y: number } | null>(null);
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<number | null>(null);
  const [version, setVersion] = useState(piece.edlVersion);
  const [fill, setFill] = useState<FillView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setVersion(piece.edlVersion), [piece.edlVersion]);
  useEffect(() => {
    if (!renders.some((r) => r.id === renderId) && renders[0]) setRenderId(renders[0].id);
  }, [renders, renderId]);

  const playPause = () => {
    const v = video.current;
    if (!v) return;
    if (v.paused) void v.play()?.catch(() => undefined);
    else v.pause();
  };

  useEffect(() => {
    if (!keys) return;
    const on = (e: KeyboardEvent) => {
      if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === ",") step(-1);
      else if (k === ".") step(1);
      else if (k === "j") seek(frame - (media?.fps ?? 30));
      else if (k === "k") playPause();
      else if (k === "l") void video.current?.play()?.catch(() => undefined);
      else if (k === "i") setRange((r) => ({ ...r, in: frame }));
      else if (k === "o") setRange((r) => ({ ...r, out: frame }));
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [keys, step, seek, frame, media]);

  const point = (e: ReactPointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    return { x: box.width ? Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) : 0, y: box.height ? Math.min(1, Math.max(0, (e.clientY - box.top) / box.height)) : 0 };
  };

  const current = version === piece.edlVersion;
  const notes = piece.notes.filter((n) => n.edlVersion === version && !n.fillId);
  const roots = notes.filter((n) => n.parentId === null).sort((a, b) => (a.frameIn ?? -1) - (b.frameIn ?? -1));
  const repliesOf = (id: number) => notes.filter((n) => n.parentId === id).reverse();
  const frames = media?.frames ?? 1;
  // A fill sits on the timeline once the render placed its words; until then (or with no render) it is listed.
  const placed = media ? piece.fills.filter((f) => f.startFrame !== null) : [];
  const unplaced = piece.fills.filter((f) => !placed.includes(f));

  const save = async () => {
    if (!media) return;
    setError(null);
    const parent = replyTo !== null ? piece.notes.find((n) => n.id === replyTo) : null;
    const frameIn = range.in ?? frame;
    const frameOut = range.out !== null && range.out >= frameIn ? range.out : null;
    try {
      await addNote(
        piece.id,
        parent
          ? { edlVersion: piece.edlVersion, parentId: parent.id, text }
          : { edlVersion: piece.edlVersion, renderId: media.renderId, frameIn, frameOut, fps: media.fps, shape, text },
      );
      setText("");
      setShape(null);
      setRange({ in: null, out: null });
      setReplyTo(null);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <section className="rr-player" aria-label="Player">
      <div className="rr-row rr-wrap">
        {renders.length > 1 ? (
          <label className="rr-field-inline">
            Render
            <select value={render?.id ?? ""} onChange={(e) => setRenderId(e.target.value)} aria-label="Render">
              {renders.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {piece.versions.length > 1 ? (
          <label className="rr-field-inline">
            Version
            <select value={version} onChange={(e) => setVersion(Number(e.target.value))} aria-label="Version">
              {piece.versions.map((v) => (
                <option key={v} value={v}>
                  v{v}
                  {v === piece.edlVersion ? " (current)" : ""}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>

      {media ? (
        <div className="rr-stage" style={{ aspectRatio: `${media.width} / ${media.height}` }}>
          <video
            ref={video}
            src={media.url}
            poster={media.poster ?? undefined}
            playsInline
            preload="auto"
            crossOrigin={media.captions ? "anonymous" : undefined}
            onClick={playPause}
            aria-label={`${render?.label ?? "Render"} of ${piece.title}`}
          >
            {media.captions ? <track kind="captions" src={media.captions} default label="Captions" /> : null}
          </video>
          <div
            className={`rr-draw${drawing ? " rr-draw-on" : ""}`}
            onPointerDown={(e) => {
              if (!drawing) return;
              drawStart.current = point(e);
              setShape({ kind: "box", ...drawStart.current, w: 0, h: 0 });
            }}
            onPointerMove={(e) => {
              const s = drawStart.current;
              if (!drawing || !s) return;
              const p = point(e);
              setShape({ kind: "box", x: s.x, y: s.y, w: p.x - s.x, h: p.y - s.y });
            }}
            onPointerUp={() => {
              drawStart.current = null;
              setDrawing(false);
            }}
          >
            {shape ? (
              <div
                className="rr-box"
                style={{
                  left: `${Math.min(shape.x, shape.x + shape.w) * 100}%`,
                  top: `${Math.min(shape.y, shape.y + shape.h) * 100}%`,
                  width: `${Math.abs(shape.w) * 100}%`,
                  height: `${Math.abs(shape.h) * 100}%`,
                }}
              />
            ) : null}
          </div>
        </div>
      ) : (
        <p className="rr-empty">Nothing rendered for this piece yet. It shows here once the render station has made it.</p>
      )}

      {media ? (
        <>
          <div className="rr-timeline" aria-label="Timeline">
            <div
              className="rr-track"
              onClick={(e) => {
                const box = e.currentTarget.getBoundingClientRect();
                if (box.width) seek(Math.round(((e.clientX - box.left) / box.width) * (frames - 1)));
              }}
            >
              {(piece.segments ?? []).map((s) => (
                <span key={s.id} className="rr-seg" style={{ left: `${fraction(s.startFrame, frames) * 100}%`, width: `${(fraction(s.endFrame, frames) - fraction(s.startFrame, frames)) * 100}%` }} title={`${s.id}${s.beat ? `, ${s.beat}` : ""}`} />
              ))}
              {range.in !== null ? <span className="rr-range" style={{ left: `${fraction(range.in, frames) * 100}%`, width: `${(fraction(range.out ?? range.in, frames) - fraction(range.in, frames)) * 100}%` }} /> : null}
              {notes
                .filter((n) => n.frameIn !== null && n.renderId === media.renderId)
                .map((n) => (
                  <span key={n.id} className="rr-mark" style={{ left: `${fraction(n.frameIn!, frames) * 100}%` }} title={n.text ?? "voice note"} />
                ))}
              <span className="rr-head" style={{ left: `${fraction(frame, frames) * 100}%` }} />
            </div>
            {placed.length ? (
              <div className="rr-fills" aria-label="Planned fills">
                {placed.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={`rr-fill rr-fill-${f.state ?? "open"}`}
                    style={{ left: `${fraction(f.startFrame ?? 0, frames) * 100}%`, width: `${Math.max(2, (fraction(f.endFrame ?? f.startFrame ?? 0, frames) - fraction(f.startFrame ?? 0, frames)) * 100)}%` }}
                    title={`${f.kind}: ${f.show}`}
                    aria-label={`Planned ${f.kind} fill: ${f.show}`}
                    onClick={() => {
                      setFill(f);
                      if (f.startFrame !== null) seek(f.startFrame);
                    }}
                  >
                    {f.kind}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <div className="rr-row rr-wrap rr-controls">
            <Button aria-label="Previous frame" onClick={() => step(-1)}>
              ‹ Frame
            </Button>
            <Button variant="primary" aria-label="Play or pause" onClick={playPause}>
              Play / pause
            </Button>
            <Button aria-label="Next frame" onClick={() => step(1)}>
              Frame ›
            </Button>
            <output className="rr-frame" aria-live="polite">
              Frame {frame} · {timecode(frame, media.fps)}
            </output>
            <Button onClick={() => setRange((r) => ({ ...r, in: frame }))}>In {range.in ?? ""}</Button>
            <Button onClick={() => setRange((r) => ({ ...r, out: frame }))}>Out {range.out ?? ""}</Button>
            <Button aria-pressed={drawing} onClick={() => setDrawing((d) => !d)}>
              {drawing ? "Drag on the frame" : shape ? "Box drawn" : "Draw a box"}
            </Button>
            {range.in !== null || shape ? (
              <Button
                onClick={() => {
                  setRange({ in: null, out: null });
                  setShape(null);
                }}
              >
                Clear
              </Button>
            ) : null}
          </div>
        </>
      ) : null}

      {unplaced.length ? (
        <div className="rr-row rr-wrap" role="group" aria-label="Planned fills not placed on the cut yet">
          <span className="rr-faint">Planned fills:</span>
          {unplaced.map((f) => (
            <button key={f.id} type="button" className={`rr-chip rr-fill-${f.state ?? "open"}`} aria-label={`Planned ${f.kind} fill: ${f.show}`} onClick={() => setFill(f)}>
              {f.kind}: {f.show}
            </button>
          ))}
        </div>
      ) : null}

      {fill ? (
        <FillPanel
          piece={piece}
          fill={fill}
          onDone={() => {
            setFill(null);
            onChanged();
          }}
        />
      ) : null}

      {current ? (
        <div className="rr-compose">
          {replyTo !== null ? (
            <p className="rr-faint">
              Replying to a note. <button type="button" className="rr-link" onClick={() => setReplyTo(null)}>Cancel</button>
            </p>
          ) : media ? (
            <p className="rr-faint">
              Note at {range.in !== null ? whereOf({ frameIn: range.in, frameOut: range.out, fps: media.fps }) : whereOf({ frameIn: frame, frameOut: null, fps: media.fps })}
            </p>
          ) : null}
          <textarea className="rr-text" aria-label="Note text" rows={2} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder="What do you see here?" />
          <Button variant="primary" disabled={!text.trim() || (!media && replyTo === null)} onClick={() => void save()}>
            {replyTo !== null ? "Reply" : "Note here"}
          </Button>
          {error ? <p className="rr-error" role="alert">{error}</p> : null}
        </div>
      ) : (
        <p className="rr-faint">v{version} was replaced by v{piece.edlVersion}. Its notes are below; new notes go on the current version.</p>
      )}

      <ol className="rr-notes" aria-label="Notes">
        {roots.map((n) => (
          <li key={n.id}>
            <button type="button" className="rr-link" disabled={n.frameIn === null || !current} onClick={() => n.frameIn !== null && seek(n.frameIn)}>
              {whereOf(n)}
            </button>
            <span>{n.text ?? (n.voice ? "Voice note, words on the way" : "")}</span>
            {n.shape ? <Chip>box</Chip> : null}
            {current ? (
              <button type="button" className="rr-link" onClick={() => setReplyTo(n.id)}>
                Reply
              </button>
            ) : null}
            {repliesOf(n.id).length ? (
              <ol>
                {repliesOf(n.id).map((r) => (
                  <li key={r.id}>{r.text ?? "Voice note, words on the way"}</li>
                ))}
              </ol>
            ) : null}
          </li>
        ))}
        {roots.length === 0 ? <li className="rr-faint">No notes on v{version} yet.</li> : null}
      </ol>
    </section>
  );
}
