// @vitest-environment jsdom
// QA M7 (part): the board says why each piece isn't in the batch, and a
// failed piece gets Retry and Kill.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Board, matches } from "./Board.tsx";
import { Feed } from "./Feed.tsx";
import { piece, quietMedia, recordFetch } from "./fixtures.test-util.ts";
import type { OrderReviewView } from "./types.ts";

beforeEach(() => quietMedia());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const failure = { text: "This piece stopped at the render step: the video failed to render. Tap Retry, or Kill it.", detail: "ffmpeg exited 1" };
const failed = () => piece({ id: "O-p02", n: 2, title: "Too loud", status: "failed", waiting: false, gate: null, batchable: false, canRetry: true, failure });

function room(): OrderReviewView {
  return {
    order: { id: "O", seq: 14, lane: "regen-civics", laneLabel: "Regen Civics", status: "producing" },
    counts: { ready: 1, passedQc: 0, flagged: 1, making: 0, failed: 1, needsRedo: 0, approved: 0, redo: 0, killed: 0 },
    batch: { items: [], count: 0, spendUsd: 0 },
    pieces: [piece({ batchable: false, holdBack: "Quality check: it's too loud." }), failed()],
    mediaExpiresAt: new Date().toISOString(),
  };
}

test("each row says why it isn't in the batch", () => {
  recordFetch();
  render(<Board room={room()} choices={{}} setChoice={() => undefined} onChanged={() => undefined} say={() => undefined} />);
  expect(screen.getByText("Not in the batch: Quality check: it's too loud.")).toBeTruthy();
  // The failed piece is under "Needs me" too, with what happened.
  expect(screen.getAllByText(failure.text).length).toBeGreaterThan(0);
});

test("a failed piece gets Retry and Kill; Retry goes to the retry route", async () => {
  const calls = recordFetch(() => ({ ok: true, piece: { id: "O-p02", status: "making" } }));
  const say = vi.fn();
  render(<Feed pieces={[failed()]} choices={{}} setChoice={() => undefined} onChanged={() => undefined} say={say} />);
  expect(screen.getByText(failure.text)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Retry" })));
  expect(calls.map((c) => [c.url, c.method])).toEqual([["/api/pieces/O-p02/retry", "POST"]]);
  expect(say).toHaveBeenCalledWith("Retrying Too loud");
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Kill" })));
  fireEvent.change(screen.getByLabelText("Note"), { target: { value: "not worth it" } });
  const sheet = screen.getByRole("dialog");
  await act(async () => fireEvent.click([...sheet.querySelectorAll("button")].find((b) => b.textContent === "Kill")!));
  expect(calls.at(-1)).toEqual({ url: "/api/pieces/O-p02/kill", method: "POST", body: { note: "not worth it" } });
});

test("a piece with a kayfabe flag is in the Kayfabe filter; one without is not", () => {
  expect(matches(piece({ kayfabe: ["bleep_or_cut: \"comedy\" (s1:w11) is masked in the tiktok captions"] }), "kayfabe")).toBe(true);
  expect(matches(piece({ kayfabe: [] }), "kayfabe")).toBe(false);
});
