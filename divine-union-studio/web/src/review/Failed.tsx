// A piece that stopped on an error (QA M7): what happened in plain words,
// the error behind Details, and Retry or Kill. Retry goes to the room's
// retry route (fix-flow's retry behind it); Kill asks why, as every Kill does.
import { useState } from "react";
import { Button, Details } from "../ui/index.tsx";
import { NoteSheet } from "./NoteSheet.tsx";
import { killFailed, retryPiece } from "./room-api.ts";
import type { PieceView } from "./types.ts";

export function FailedPanel({ piece, onChanged, say }: { piece: PieceView; onChanged: () => void; say: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [killing, setKilling] = useState(false);
  if (!piece.failure) return null;
  const retry = async () => {
    setBusy(true);
    try {
      await retryPiece(piece.id);
      say(`Retrying ${piece.title}`);
      onChanged();
    } catch (err) {
      say(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="rr-blocked" role="status">
      <strong>This piece stopped</strong>
      <p>{piece.failure.text}</p>
      <Details text={piece.failure.detail} />
      <div className="rr-actions">
        <Button variant="kill" disabled={busy} onClick={() => setKilling(true)}>
          Kill
        </Button>
        {piece.canRetry ? (
          <Button variant="primary" disabled={busy} onClick={() => void retry()}>
            Retry
          </Button>
        ) : null}
      </div>
      <NoteSheet
        open={killing}
        mode="kill"
        pieceId={piece.id}
        allowVoice={false}
        onClose={() => setKilling(false)}
        onSend={async (r) => {
          await killFailed(piece.id, r.text || null);
          say(`Killed ${piece.title}`);
          onChanged();
        }}
      />
    </div>
  );
}
