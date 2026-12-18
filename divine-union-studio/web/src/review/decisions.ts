// Approve, Redo and Kill from any view of the room, through the decide route.
// A Redo carries the piece's frame notes on its current version as pins.
import { useCallback } from "react";
import { ApiError } from "../lib/api.ts";
import { decide } from "./room-api.ts";
import type { Choice, PieceView } from "./types.ts";

/** The frame notes a Redo pins: this version's, not replies, not fills. */
export const pinsOf = (p: PieceView): number[] =>
  p.notes.filter((n) => n.edlVersion === p.edlVersion && n.frameIn !== null && n.parentId === null && !n.fillId).map((n) => n.id);

/** What Rye reads when a decision didn't go through. */
export function decisionError(err: unknown): string {
  if (err instanceof ApiError && err.code === "already_decided") return "Someone decided this piece first. It shows as it is now.";
  return err instanceof Error ? err.message : String(err);
}

export function useDecisions(after: (message: string) => void) {
  const approve = useCallback(
    async (piece: PieceView, choice: Choice) => {
      const platforms = Object.fromEntries(Object.entries(choice.platforms).filter(([, kept]) => !kept));
      await decide(piece, { decision: "approve", choice: { ...(choice.hook ? { hook: choice.hook } : {}), platforms } });
      after(`Approved ${piece.title}`);
    },
    [after],
  );
  const redo = useCallback(
    async (piece: PieceView, words: { text: string; voice: string | null }) => {
      await decide(piece, { decision: "redo", note: words.text || null, pins: pinsOf(piece), ...(words.voice ? { voice: words.voice } : {}) });
      after(`Redo sent for ${piece.title}`);
    },
    [after],
  );
  const kill = useCallback(
    async (piece: PieceView, words: { text: string; voice: string | null }) => {
      await decide(piece, { decision: "kill", note: words.text || null, ...(words.voice ? { voice: words.voice } : {}) });
      after(`Killed ${piece.title}`);
    },
    [after],
  );
  return { approve, redo, kill };
}
