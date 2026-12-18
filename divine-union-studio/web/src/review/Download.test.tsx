// @vitest-environment jsdom
// QA B1: Rye can download a platform's files from the Package sheet. The
// page asks for the zip, asks again while it is being made (202), and then
// shows a real link he taps (iOS Safari drops a window a script opens after
// an await). "Get all the files" does the same for every platform kept.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { PiecePanel } from "./PiecePanel.tsx";
import { piece, quietMedia, type Call } from "./fixtures.test-util.ts";

beforeEach(() => quietMedia());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** fetch answering the zip route: 202 the first `waits` times per package, then a signed link. */
function zipFetch(waits: number) {
  const calls: Call[] = [];
  const seen = new Map<string, number>();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), method: init?.method ?? "GET", body: init?.body ? JSON.parse(String(init.body)) : null });
      const n = (seen.get(url) ?? 0) + 1;
      seen.set(url, n);
      const pkg = /\/api\/packages\/([^/]+)\/zip/.exec(url)?.[1];
      if (n <= waits) return new Response(JSON.stringify({ ok: true, queued: true }), { status: 202 });
      return new Response(JSON.stringify({ ok: true, url: `https://r2.test/zips/${pkg}.zip?ttl=14400` }), { status: 200 });
    }),
  );
  return calls;
}

const approved = () =>
  piece({
    status: "approved",
    waiting: false,
    platforms: [
      { platform: "tiktok", label: "TikTok", packageId: "pkg-1", fields: { title: "Planting day" }, lint: [], media: null },
      { platform: "youtube_short", label: "YouTube Shorts", packageId: "pkg-2", fields: { title: "Planting day" }, lint: [], media: null },
    ],
  });

test("Download asks for the zip, waits while it is made, then shows a link to tap", async () => {
  vi.useFakeTimers();
  const calls = zipFetch(1);
  const open = vi.fn();
  vi.stubGlobal("open", open);
  render(<PiecePanel piece={approved()} choice={{ platforms: {} }} setChoice={() => undefined} onChanged={() => undefined} />);
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Download TikTok files" })));
  expect(screen.getByText("Getting the TikTok files ready")).toBeTruthy();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(3000);
  });
  const link = screen.getByRole("link", { name: "Save the TikTok files" }) as HTMLAnchorElement;
  expect(link.href).toBe("https://r2.test/zips/pkg-1.zip?ttl=14400");
  expect(calls.map((c) => [c.url, c.method])).toEqual([
    ["/api/packages/pkg-1/zip", "POST"],
    ["/api/packages/pkg-1/zip", "POST"],
  ]);
  expect(open).not.toHaveBeenCalled();
});

test("Get all the files makes a link for every platform kept", async () => {
  zipFetch(0);
  render(<PiecePanel piece={approved()} choice={{ platforms: { youtube_short: false } }} setChoice={() => undefined} onChanged={() => undefined} />);
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Get all the files" })));
  expect(screen.getByRole("link", { name: "Save the TikTok files" })).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Save the YouTube Shorts files" })).toBeNull();
});

test("a refusal says what to do next", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ ok: false, code: "not_ready", error: "The files aren't ready yet: the package is still being written. Try again in a minute." }), { status: 409 })),
  );
  render(<PiecePanel piece={approved()} choice={{ platforms: {} }} setChoice={() => undefined} onChanged={() => undefined} />);
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Download TikTok files" })));
  expect(screen.getByText("The files aren't ready yet: the package is still being written. Try again in a minute.")).toBeTruthy();
});
