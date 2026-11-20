// The sheet for words: a Redo's note, a Kill's why, a note pinned to a frame.
// Type it, or hold to record (the drop page's recorder); a recording uploads
// to a key the server picks and comes back as a ticket.
import { useEffect, useRef, useState } from "react";
import { KILL_PROMPT } from "../../../shared/kill-prompt.ts";
import { startRecording, recordingType, type Recording } from "../drop/recorder.ts";
import { Button, Sheet } from "../ui/index.tsx";
import { uploadVoice } from "./room-api.ts";

export type NoteMode = "redo" | "kill" | "frame";

/** What a Kill asks, word for word the same in the room and in Telegram. */
export { KILL_PROMPT };

export type NoteResult = { text: string; voice: string | null };

const TITLES: Record<NoteMode, string> = {
  redo: "Redo: what should change?",
  kill: "Kill this piece?",
  frame: "Note on this frame",
};

export function NoteSheet({
  open,
  mode,
  pieceId,
  where,
  pins = 0,
  allowVoice = true,
  onClose,
  onSend,
}: {
  /** False where the route takes words only (a failed piece's Kill). */
  allowVoice?: boolean;
  open: boolean;
  mode: NoteMode;
  pieceId: string;
  /** "At 0:13.7 (frame 412)", for a frame note. */
  where?: string;
  /** Frame notes already on the piece that a Redo will carry. */
  pins?: number;
  onClose: () => void;
  onSend: (r: NoteResult) => Promise<void>;
}) {
  const [text, setText] = useState("");
  const [voice, setVoice] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "recording" | "uploading" | "sending">("idle");
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Recording | null>(null);

  useEffect(() => {
    if (!open) {
      setText("");
      setVoice(null);
      setError(null);
      setState("idle");
    }
  }, [open]);

  const finish = async (blob: Blob) => {
    setState("uploading");
    try {
      setVoice(await uploadVoice(pieceId, blob));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
    setState("idle");
  };

  const hold = async () => {
    setError(null);
    try {
      rec.current = await startRecording((blob) => void finish(blob));
      setState("recording");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };
  const release = async () => {
    const r = rec.current;
    rec.current = null;
    if (r) await finish(await r.stop());
  };

  const empty = !text.trim() && !voice;
  const needsWords = mode === "frame" || (mode === "redo" && pins === 0);
  const send = async () => {
    setState("sending");
    setError(null);
    try {
      await onSend({ text: text.trim(), voice });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setState("idle");
    }
  };

  return (
    <Sheet open={open} title={TITLES[mode]} onClose={onClose}>
      {mode === "kill" ? <p className="rr-faint">{KILL_PROMPT}</p> : null}
      {where ? <p className="rr-faint">{where}</p> : null}
      {mode === "redo" && pins > 0 ? <p className="rr-faint">{pins === 1 ? "Your frame note goes with it." : `Your ${pins} frame notes go with it.`}</p> : null}
      <textarea
        className="rr-text"
        aria-label="Note"
        rows={3}
        maxLength={2000}
        value={text}
        placeholder={mode === "kill" ? "Optional" : "Type, or hold the mic"}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="rr-row">
        {allowVoice && recordingType() !== null ? (
          <Button
            aria-label="Hold to record"
            // QA 10: no iOS callout, magnifier or text selection while the finger is down.
            className={`rr-hold${state === "recording" ? " rr-rec-on" : ""}`}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture?.(e.pointerId);
              void hold();
            }}
            onPointerUp={() => void release()}
            onPointerCancel={() => void release()}
            onPointerLeave={() => state === "recording" && void release()}
            onContextMenu={(e) => e.preventDefault()}
          >
            {state === "recording" ? "Recording, let go to stop" : state === "uploading" ? "Saving the recording" : voice ? "Recorded. Hold to redo it" : "Hold to record"}
          </Button>
        ) : null}
        <Button variant={mode === "kill" ? "kill" : mode === "redo" ? "redo" : "primary"} disabled={state !== "idle" || (needsWords && empty)} onClick={() => void send()}>
          {mode === "redo" ? "Send Redo" : mode === "kill" ? (empty ? "Kill without a why" : "Kill") : "Save note"}
        </Button>
      </div>
      {error ? <p className="rr-error" role="alert">{error}</p> : null}
    </Sheet>
  );
}
