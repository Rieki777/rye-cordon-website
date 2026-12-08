// The review room's calls to app/web/review.ts. Same origin; the session
// cookie rides along and every POST carries the CSRF value (lib/api.ts).
import { api } from "../lib/api.ts";
import type { Choice, NoteView, OrderListView, OrderReviewView, PieceView, Shape } from "./types.ts";

export const loadOrders = () => api<OrderListView>("/api/review");
export const loadOrder = (orderId: string) => api<OrderReviewView>(`/api/orders/${encodeURIComponent(orderId)}/review`);
export const loadPiece = (pieceId: string) =>
  api<{ piece: PieceView; history: { id: string; status: string; note: string | null; decidedAt: string | null }[] }>(`/api/pieces/${encodeURIComponent(pieceId)}`);

export type DecideBody = { decision: "approve" | "redo" | "kill"; note?: string | null; choice?: Choice & { edits?: Record<string, Record<string, string>> }; pins?: number[]; voice?: string };

export function decide(piece: PieceView, body: DecideBody, version?: number) {
  if (!piece.gate) throw new Error(`piece ${piece.id} has no gate`);
  return api<{ gate: { id: string; version: number; status: string } }>(`/api/gates/${piece.gate.id}/decide`, {
    method: "POST",
    body: { ...body, version: version ?? piece.gate.version },
  });
}

export const batch = (orderId: string, items: { gateId: string; version: number }[]) =>
  api<{ decided: string[]; skipped: { gateId: string; reason: string; why?: string }[] }>("/api/gates/batch", {
    method: "POST",
    body: { orderId, items, count: items.length },
  });

export type NewNote = {
  edlVersion: number;
  renderId?: string | null;
  frameIn?: number | null;
  frameOut?: number | null;
  fps?: number | null;
  shape?: Shape | null;
  text?: string | null;
  voice?: string;
  parentId?: number | null;
  fill?: { id: string; action: "keep" | "drop" | "note" };
};

export const addNote = (pieceId: string, note: NewNote) => api<{ note: NoteView }>(`/api/pieces/${encodeURIComponent(pieceId)}/notes`, { method: "POST", body: note });

/** Uploads a recorded voice note to the key the server picks; returns its ticket. */
export async function uploadVoice(pieceId: string, blob: Blob): Promise<string> {
  const { putUrl, ticket, contentType } = await api<{ putUrl: string; ticket: string; contentType: string }>("/api/notes/audio", {
    method: "POST",
    body: { pieceId, type: blob.type || "audio/mp4", size: blob.size },
  });
  const res = await fetch(putUrl, { method: "PUT", body: blob, headers: { "content-type": contentType } });
  if (!res.ok) throw new Error(`The voice note didn't upload (${res.status}). Try again.`);
  return ticket;
}

export const editPackage = (pieceId: string, packageId: string, fields: Record<string, string>) =>
  api<{ before: Record<string, string>; after: Record<string, string> }>(`/api/packages/${encodeURIComponent(packageId)}/edit`, { method: "POST", body: { pieceId, fields } });

/** A failed piece, started again from where it stopped (QA M7). */
export const retryPiece = (pieceId: string) => api<{ piece: { id: string; status: string } }>(`/api/pieces/${encodeURIComponent(pieceId)}/retry`, { method: "POST", body: {} });

/** A failed piece, killed, with its why (QA M7). */
export const killFailed = (pieceId: string, note: string | null) =>
  api<{ piece: { id: string; status: string } }>(`/api/pieces/${encodeURIComponent(pieceId)}/kill`, { method: "POST", body: note ? { note } : {} });

/** A package's zip (app/web/packages.ts): a signed link once it is made, or queued (202) while it is. */
export const zipPackage = (packageId: string) => api<{ url?: string; queued?: boolean }>(`/api/packages/${encodeURIComponent(packageId)}/zip`, { method: "POST", body: {} });

export const chooseWindow = (pieceId: string, windowId: string, choice: "enhanced" | "original") =>
  api(`/api/windows/${encodeURIComponent(windowId)}/choice`, { method: "POST", body: { pieceId, choice } });

export const sendFeedback = (text: string, page: string, lane?: string) => api("/api/feedback", { method: "POST", body: { text, page, ...(lane ? { lane } : {}) } });
