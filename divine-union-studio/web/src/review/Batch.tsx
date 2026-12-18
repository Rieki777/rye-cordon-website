// Batch approve (M1 1.7): "Approve the 19 that passed QC with no flags",
// with the count and the spend; one confirmation, one gate decision per
// piece, one transaction. Long-form never comes in a batch (the server
// builds the set without it, and refuses it if sent).
import { useState } from "react";
import { Button, Dialog } from "../ui/index.tsx";
import { batch } from "./room-api.ts";
import type { OrderReviewView } from "./types.ts";

export function Batch({ open, room, onClose, onDone }: { open: boolean; room: OrderReviewView; onClose: () => void; onDone: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const items = room.batch.items;
  const titles = items.map((i) => room.pieces.find((p) => p.id === i.pieceId)?.title ?? i.pieceId);
  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await batch(room.order.id, items.map(({ gateId, version }) => ({ gateId, version })));
      const left = r.skipped.length ? ` ${r.skipped.length} changed meanwhile and were left alone.` : "";
      onDone(`Approved ${r.decided.length}.${left}`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} title={`Approve the ${items.length} that passed QC with no flags`} onClose={onClose}>
      <p>
        {items.length} {items.length === 1 ? "piece" : "pieces"}, ${room.batch.spendUsd.toFixed(2)} spent on them. Long-form isn't in here: each needs its own Approve.
      </p>
      <ul className="rr-batch-list">
        {titles.map((t, i) => (
          <li key={items[i]!.gateId}>{t}</li>
        ))}
      </ul>
      <div className="rr-row">
        <Button onClick={onClose}>Not yet</Button>
        <Button variant="approve" disabled={busy || items.length === 0} onClick={() => void confirm()}>
          Approve {items.length}
        </Button>
      </div>
      {error ? <p className="rr-error" role="alert">{error}</p> : null}
    </Dialog>
  );
}
