// @vitest-environment jsdom
// M1 1.7: the player's frame stepping. A frame step seeks to the middle of
// the next frame; , and . step from the keyboard; a note saves the frame on
// screen (or the in and out range); a planned fill is kept or dropped.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { piece, quietMedia, recordFetch } from "./fixtures.test-util.ts";
import { Player } from "./Player.tsx";

let times: number[];
beforeEach(() => {
  ({ times } = quietMedia());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const frameLabel = () => screen.getByRole("status").textContent;

test("frame steps seek inside each frame and read back as that frame", () => {
  render(<Player piece={piece()} onChanged={() => undefined} keys />);
  expect(frameLabel()).toBe("Frame 0 · 0:00.0");
  fireEvent.click(screen.getByRole("button", { name: "Next frame" }));
  expect(frameLabel()).toBe("Frame 1 · 0:00.0");
  expect(times.at(-1)).toBeCloseTo(1.5 / 30, 9);
  fireEvent.keyDown(window, { key: "." });
  fireEvent.keyDown(window, { key: "." });
  expect(frameLabel()).toBe("Frame 3 · 0:00.1");
  expect(times.at(-1)).toBeCloseTo(3.5 / 30, 9);
  fireEvent.keyDown(window, { key: "," });
  expect(frameLabel()).toBe("Frame 2 · 0:00.0");
  fireEvent.click(screen.getByRole("button", { name: "Previous frame" }));
  fireEvent.click(screen.getByRole("button", { name: "Previous frame" }));
  fireEvent.click(screen.getByRole("button", { name: "Previous frame" }));
  expect(frameLabel()).toBe("Frame 0 · 0:00.0");
});

test("a stream that doesn't start at 0 seeks from its first frame", () => {
  render(<Player piece={piece({ master: { ...piece().master!, startTime: 0.5 } })} onChanged={() => undefined} keys />);
  fireEvent.keyDown(window, { key: "." });
  expect(times.at(-1)).toBeCloseTo(0.5 + 1.5 / 30, 9);
});

test("keys typed into the note box don't step frames", () => {
  render(<Player piece={piece()} onChanged={() => undefined} keys />);
  const box = screen.getByLabelText("Note text");
  fireEvent.keyDown(box, { key: "." });
  expect(frameLabel()).toBe("Frame 0 · 0:00.0");
});

test("a note saves the frame on screen, or the in and out range", async () => {
  const calls = recordFetch(() => ({ ok: true, note: {} }));
  const changed = vi.fn();
  render(<Player piece={piece()} onChanged={changed} keys />);
  for (let i = 0; i < 4; i++) fireEvent.keyDown(window, { key: "." });
  fireEvent.change(screen.getByLabelText("Note text"), { target: { value: "cut here" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Note here" })));
  fireEvent.keyDown(window, { key: "i" });
  for (let i = 0; i < 6; i++) fireEvent.keyDown(window, { key: "." });
  fireEvent.keyDown(window, { key: "o" });
  fireEvent.change(screen.getByLabelText("Note text"), { target: { value: "this stretch drags" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Note here" })));
  expect(calls.map((c) => c.body)).toEqual([
    { edlVersion: 1, renderId: "p01-master", frameIn: 4, frameOut: null, fps: 30, shape: null, text: "cut here" },
    { edlVersion: 1, renderId: "p01-master", frameIn: 4, frameOut: 10, fps: 30, shape: null, text: "this stretch drags" },
  ]);
  expect(changed).toHaveBeenCalledTimes(2);
});

test("a planned fill sits on the timeline; tapping it seeks there and offers keep, drop or a note", async () => {
  const calls = recordFetch(() => ({ ok: true, note: {} }));
  render(<Player piece={piece()} onChanged={() => undefined} />);
  fireEvent.click(screen.getByRole("button", { name: "Planned broll fill: hands in soil" }));
  expect(frameLabel()).toBe("Frame 120 · 0:04.0");
  expect(screen.getByText(/Planned, not rendered yet/)).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Drop" })));
  expect(calls.map((c) => [c.url, c.body])).toEqual([["/api/pieces/01J8X00000000000000000ABCD-p01/notes", { edlVersion: 1, fill: { id: "f1", action: "drop" }, text: null }]]);
});
