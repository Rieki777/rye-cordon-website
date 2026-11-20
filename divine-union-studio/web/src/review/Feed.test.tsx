// @vitest-environment jsdom
// M1 1.7: the feed's gestures. Swipe right approves (with the hook picked),
// swipe left opens the Redo sheet, a long press opens a note at the frame on
// screen, and a vertical move (the feed scrolling) does nothing.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Feed } from "./Feed.tsx";
import { piece, quietMedia, recordFetch } from "./fixtures.test-util.ts";
import type { Choice } from "./types.ts";

beforeEach(() => {
  quietMedia();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function show(choices: Record<string, Choice> = {}) {
  const onChanged = vi.fn();
  const say = vi.fn();
  render(<Feed pieces={[piece()]} choices={choices} setChoice={() => undefined} onChanged={onChanged} say={say} />);
  return { swipe: screen.getByTestId(`swipe-${piece().id}`), onChanged, say };
}

const drag = (el: HTMLElement, from: [number, number], to: [number, number]) => {
  fireEvent.pointerDown(el, { clientX: from[0], clientY: from[1], pointerId: 1 });
  fireEvent.pointerMove(el, { clientX: to[0], clientY: to[1], pointerId: 1 });
  fireEvent.pointerUp(el, { clientX: to[0], clientY: to[1], pointerId: 1 });
};

test("swipe right approves the piece with the hook Rye picked, after 5 seconds he can undo in", async () => {
  vi.useFakeTimers();
  const calls = recordFetch(() => ({ ok: true, gate: { id: "g", version: 1, status: "approved" } }));
  const { swipe, say } = show({ [piece().id]: { hook: "h2", platforms: { tiktok: false } } });
  await act(async () => drag(swipe, [100, 300], [260, 310]));
  // Nothing is sent yet: an Undo shows for 5 seconds.
  expect(calls).toEqual([]);
  expect(screen.getByRole("button", { name: "Undo" })).toBeTruthy();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(4900);
  });
  expect(calls).toEqual([]);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(200);
  });
  expect(calls).toEqual([
    { url: "/api/gates/01J8X0000000000000000GATE1/decide", method: "POST", body: { decision: "approve", choice: { hook: "h2", platforms: { tiktok: false } }, version: 0 } },
  ]);
  expect(say).toHaveBeenCalledWith("Approved Planting day");
});

test("Undo within 5 seconds sends nothing", async () => {
  vi.useFakeTimers();
  const calls = recordFetch();
  const { swipe } = show();
  await act(async () => drag(swipe, [100, 300], [260, 310]));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Undo" })));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(6000);
  });
  expect(calls).toEqual([]);
  expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
});

test("the Approve button sends at once: only the swipe waits", async () => {
  const calls = recordFetch(() => ({ ok: true, gate: { id: "g", version: 1, status: "approved" } }));
  show();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Approve" })));
  expect(calls).toHaveLength(1);
});

test("the hold-to-record button can't open the iOS callout or select text", async () => {
  vi.stubGlobal("MediaRecorder", Object.assign(function () {}, { isTypeSupported: () => true }));
  const { swipe } = show();
  await act(async () => drag(swipe, [300, 300], [120, 290]));
  const hold = screen.getByRole("button", { name: "Hold to record" });
  expect(hold.className).toContain("rr-hold");
  const menu = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
  hold.dispatchEvent(menu);
  expect(menu.defaultPrevented).toBe(true);
});

test("swipe left opens the Redo sheet, and its note goes with the Redo", async () => {
  const calls = recordFetch();
  const { swipe } = show();
  await act(async () => drag(swipe, [300, 300], [120, 290]));
  expect(calls).toEqual([]);
  const sheet = screen.getByRole("dialog", { name: "Redo: what should change?" });
  expect(sheet).toBeTruthy();
  const send = screen.getByRole("button", { name: "Send Redo" }) as HTMLButtonElement;
  expect(send.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("Note"), { target: { value: "open on the laugh" } });
  await act(async () => fireEvent.click(send));
  expect(calls.map((c) => c.body)).toEqual([{ decision: "redo", note: "open on the laugh", pins: [], version: 0 }]);
});

test("a long press opens a note pinned to the frame on screen", async () => {
  vi.useFakeTimers();
  const calls = recordFetch(() => ({ ok: true, note: {} }));
  const { swipe } = show();
  const video = swipe.querySelector("video")!;
  video.currentTime = 412.2 / 30;
  fireEvent.timeUpdate(video);
  fireEvent.pointerDown(swipe, { clientX: 100, clientY: 300, pointerId: 1 });
  await act(async () => {
    vi.advanceTimersByTime(600);
  });
  fireEvent.pointerUp(swipe, { clientX: 101, clientY: 301, pointerId: 1 });
  expect(screen.getByRole("dialog", { name: "Note on this frame" })).toBeTruthy();
  expect(screen.getByText("At 0:13.7 (frame 412)")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Note"), { target: { value: "the logo covers his face" } });
  vi.useRealTimers();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save note" })));
  expect(calls.map((c) => [c.url, c.body])).toEqual([
    ["/api/pieces/01J8X00000000000000000ABCD-p01/notes", { edlVersion: 1, renderId: "p01-master", frameIn: 412, fps: 30, text: "the logo covers his face" }],
  ]);
});

test("a vertical move is the feed scrolling: nothing happens", async () => {
  const calls = recordFetch();
  const { swipe } = show();
  await act(async () => drag(swipe, [100, 500], [150, 200]));
  expect(calls).toEqual([]);
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("a piece already decided has no gestures and no decision buttons", async () => {
  const calls = recordFetch();
  render(<Feed pieces={[piece({ waiting: false, status: "approved" })]} choices={{}} setChoice={() => undefined} onChanged={() => undefined} say={() => undefined} />);
  await act(async () => drag(screen.getByTestId(`swipe-${piece().id}`), [100, 300], [300, 300]));
  expect(calls).toEqual([]);
  expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
});

test("a piece with no video offers Redo and Kill, never Approve, and says why with the detail behind a toggle", async () => {
  const calls = recordFetch();
  const blocked = {
    title: "Needs a Redo: the edit didn't pass its checks",
    text: "The edit didn't pass its checks: a caption isn't on screen long enough to read. Tap Redo with a note, or Kill it.",
    detail: "This edit failed Check, so it wasn't rendered: C06 h1/full: on screen 0.94 s",
  };
  render(<Feed pieces={[piece({ master: null, approvable: false, blocked })]} choices={{}} setChoice={() => undefined} onChanged={vi.fn()} say={vi.fn()} />);
  expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
  expect(screen.getByRole("button", { name: "Redo" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Kill" })).toBeTruthy();
  expect(screen.getByText(blocked.title)).toBeTruthy();
  expect(screen.getByText(blocked.text)).toBeTruthy();
  const details = screen.getByText("Details").closest("details")!;
  expect(details.open).toBe(false);
  expect(details.textContent).toContain("C06");
  await act(async () => drag(screen.getByTestId(`swipe-${piece().id}`), [100, 300], [300, 305]));
  expect(calls).toEqual([]);
});

test("a piece back in review after a failed re-edit says why, above its chips", () => {
  const why = "The re-edit didn't pass its checks: C07: a cut lands mid-word. Redo again with a different note, Approve as is, or Kill.";
  render(<Feed pieces={[piece({ reopened: why, redoCount: 1 })]} choices={{}} setChoice={() => undefined} onChanged={vi.fn()} say={vi.fn()} />);
  expect(screen.getByRole("status").textContent).toBe(why);
});
