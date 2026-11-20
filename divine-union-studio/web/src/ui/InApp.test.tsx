// @vitest-environment jsdom
// QA M5: inside Telegram's in-app browser the page says to open it in
// Safari, with a button that copies a fresh one-time link to paste there.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { recordFetch } from "../review/fixtures.test-util.ts";
import { InAppBanner, SAFARI_LINE, inAppBrowser } from "./InApp.tsx";

afterEach(() => {
  cleanup();
  delete (window as unknown as Record<string, unknown>).TelegramWebviewProxy;
  vi.unstubAllGlobals();
});

const SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const WEBVIEW = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";

test("Telegram's in-app browser and iOS web views are spotted; Safari isn't", () => {
  expect(inAppBrowser({ navigator: { userAgent: SAFARI } })).toBe(false);
  expect(inAppBrowser({ navigator: { userAgent: SAFARI }, TelegramWebviewProxy: {} })).toBe(true);
  expect(inAppBrowser({ navigator: { userAgent: WEBVIEW } })).toBe(true);
  expect(inAppBrowser({ navigator: { userAgent: `${SAFARI} Telegram-Android/11.2` } })).toBe(true);
});

test("the banner copies a fresh one-time link to this page", async () => {
  (window as unknown as Record<string, unknown>).TelegramWebviewProxy = {};
  history.replaceState(null, "", "/review/ORDER1");
  const calls = recordFetch(() => ({ ok: true, link: "https://studio.test/enter?t=fresh" }));
  const written: string[] = [];
  vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText: async (t: string) => void written.push(t) } });
  render(<InAppBanner />);
  expect(screen.getByText(SAFARI_LINE)).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Copy a link for Safari" })));
  expect(calls.map((c) => [c.url, c.body])).toEqual([["/api/link", { next: "/review/ORDER1" }]]);
  expect(written).toEqual(["https://studio.test/enter?t=fresh"]);
  expect(screen.getByText(/Copied\. Open Safari and paste it/)).toBeTruthy();
});

test("no banner in Safari", () => {
  render(<InAppBanner />);
  expect(screen.queryByText(SAFARI_LINE)).toBeNull();
});
