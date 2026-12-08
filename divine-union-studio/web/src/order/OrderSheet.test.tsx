// @vitest-environment jsdom
// QA M6: the order sheet shows the plan in plain words with the brief check
// behind Details, and Approve, Edit (a note) and Kill go to the sheet's
// decide route with the gate and plan versions it showed.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { recordFetch } from "../review/fixtures.test-util.ts";
import { OrderSheet, type SheetView } from "./OrderSheet.tsx";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const VIEW: SheetView = {
  order: { id: "O1", seq: 14, lane: "divine-union", laneLabel: "Divine Union", status: "plan_review" },
  plan: {
    version: 2,
    mode: "pieces",
    questions: ["Which hook first?"],
    deferred: [],
    pieces: [
      {
        n: 1,
        lane: "divine-union",
        series: null,
        format: "short",
        intent: "Aura tax shorts",
        count: 3,
        platforms: ["tiktok", "youtube_short"],
        sources: [{ source_id: "S1" }],
        status: "planned",
        deferred: ["B-roll (next build)"],
        tier_a_only: true,
        check: { turn: "the tax is real", payoff: "she pays", moment: "the receipt", motif: "the ledger" },
        fills: [{ kind: "broll", show: "a cash register" }],
      },
    ],
  },
  gate: { id: "G1", version: 0, status: "open" },
  summary: { pieces: 3, line: "3 pieces, about 40 cents, ready by 3:40 pm, about 5 minutes of your review" },
  videos: { S1: 1 },
  labels: { platforms: { tiktok: "TikTok", youtube_short: "Shorts" }, lengths: { "1": "30-45 s" }, groups: { "divine-union|": "Divine Union" } },
};

async function show() {
  const calls = recordFetch((c) => (c.method === "GET" ? { ok: true, ...VIEW } : { ok: true, status: "producing" }));
  await act(async () => {
    render(<OrderSheet seq="14" />);
  });
  return calls;
}

test("the plan in plain words, the check behind Details", async () => {
  await show();
  expect(screen.getByText(VIEW.summary!.line)).toBeTruthy();
  expect(screen.getByText("1. 3 shorts, 30-45 s")).toBeTruthy();
  expect(screen.getByText("Aura tax shorts")).toBeTruthy();
  expect(screen.getByText("For TikTok, Shorts. From video 1")).toBeTruthy();
  expect(screen.getByText("Which hook first?")).toBeTruthy();
  const details = screen.getByText("Details").closest("details")!;
  expect(details.open).toBe(false);
  expect(details.textContent).toContain("the receipt");
  expect(details.textContent).toContain("No paid voice cleanup");
});

test("Approve sends the versions the page showed", async () => {
  const calls = await show();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Approve plan" })));
  expect(calls.filter((c) => c.method === "POST").map((c) => [c.url, c.body])).toEqual([["/api/order-sheet/14/decide", { decision: "approve", gateVersion: 0, planVersion: 2 }]]);
  expect(screen.getByText(/^Approved\. The pieces are being made/)).toBeTruthy();
});

test("Edit needs a note", async () => {
  const calls = await show();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Edit" })));
  const send = screen.getByRole("button", { name: "Send edit" }) as HTMLButtonElement;
  expect(send.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("Note"), { target: { value: "Only two shorts" } });
  await act(async () => fireEvent.click(send));
  expect(calls.filter((c) => c.method === "POST").map((c) => c.body)).toEqual([{ decision: "edit", gateVersion: 0, planVersion: 2, note: "Only two shorts" }]);
});
