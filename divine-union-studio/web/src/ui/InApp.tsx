// Telegram's in-app browser keeps its own cookies, so a session made there
// is gone the next time, and big uploads die when Rye switches apps (QA M5).
// On a page opened inside it, a banner says to open it in Safari, with a
// button that copies a fresh one-time link (POST /api/link) to paste there.
import { useState } from "react";
import { api } from "../lib/api.ts";

type Win = { navigator: { userAgent: string } } & Record<string, unknown>;

/** True inside Telegram's in-app browser (its injected proxy, or its user agent) or another app's web view on iOS. */
export function inAppBrowser(w: Win = window as unknown as Win): boolean {
  if ("TelegramWebviewProxy" in w || "TelegramWebview" in w) return true;
  const ua = w.navigator.userAgent;
  if (/Telegram/i.test(ua)) return true;
  // An iOS web view: an iPhone's WebKit with no Safari in its name.
  return /iPhone|iPad|iPod/.test(ua) && /AppleWebKit/.test(ua) && !/Safari\//.test(ua);
}

/** Copies text; iOS needs the write to start inside the tap, so the link comes as a promise. */
async function copyLater(text: Promise<string>): Promise<void> {
  const Item = (globalThis as { ClipboardItem?: typeof ClipboardItem }).ClipboardItem;
  if (Item && navigator.clipboard?.write) {
    await navigator.clipboard.write([new Item({ "text/plain": text.then((t) => new Blob([t], { type: "text/plain" })) })]);
    return;
  }
  await navigator.clipboard.writeText(await text);
}

export const SAFARI_LINE = "Open this in Safari so uploads and sign-in stick.";

export function InAppBanner({ className = "" }: { className?: string }) {
  const [shown] = useState(() => typeof window !== "undefined" && inAppBrowser());
  const [state, setState] = useState<{ kind: "idle" } | { kind: "copied" } | { kind: "manual"; link: string }>({ kind: "idle" });
  if (!shown) return null;
  const copy = () => {
    const here = `${location.pathname}${location.search}`;
    const link = api<{ link: string }>("/api/link", { method: "POST", body: { next: here } }).then(
      (r) => r.link,
      () => location.href,
    );
    copyLater(link).then(
      () => setState({ kind: "copied" }),
      async () => setState({ kind: "manual", link: await link }),
    );
  };
  return (
    <div className={`inapp ${className}`} role="note">
      <p>{SAFARI_LINE}</p>
      <button type="button" className="inapp-copy" onClick={copy}>
        Copy a link for Safari
      </button>
      {state.kind === "copied" ? <p className="inapp-faint">Copied. Open Safari and paste it in the address bar. It works once, for 10 minutes.</p> : null}
      {state.kind === "manual" ? (
        <label className="inapp-faint">
          Copy this, then paste it in Safari:
          <input readOnly value={state.link} onFocus={(e) => e.currentTarget.select()} aria-label="Link for Safari" />
        </label>
      ) : null}
    </div>
  );
}
