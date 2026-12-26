/** @jsxRuntime automatic @jsxImportSource react */
/*
 * Small pieces the circle screens share: a refused step turned into kind
 * words, an "are you sure" that asks before doing, copy and share buttons
 * for links, a stepper for "how many", a thin bar, and a note's web
 * addresses drawn as safe links.
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Minus, Plus } from "lucide-react";
import { Button, NewTab } from "@/components/wedding/kit";
import { TROUBLE, useWedding } from "@/components/wedding/store";
import type { Step } from "@shared/wedding/steps";
import { SEED, seedLine, type SeedKind } from "@shared/wedding/dayWords";
import { findItParts } from "./helpers";

/** Take a step and remember whether it was refused, so the form that asked can say why. */
export function useTry() {
  const { act, error, busy } = useWedding();
  const [failed, setFailed] = useState(false);
  const run = useCallback(
    async (step: Step) => {
      setFailed(false);
      const r = await act(step);
      if (!r) setFailed(true);
      return r;
    },
    [act],
  );
  const why = failed && error ? TROUBLE[error] : null;
  return { run, busy, why, clear: () => setFailed(false) };
}

/** A button that asks first. Pressing it shows the question with a yes and a no. */
export function AskFirst({
  label,
  question,
  yes,
  onYes,
  disabled,
  variant = "quiet",
}: {
  label: string;
  question: ReactNode;
  yes: string;
  onYes: () => void | Promise<void>;
  disabled?: boolean;
  variant?: "quiet" | "outline";
}) {
  const [asking, setAsking] = useState(false);
  const first = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (asking) first.current?.focus();
  }, [asking]);
  if (!asking) {
    return (
      <Button variant={variant} disabled={disabled} onClick={() => setAsking(true)}>
        {label}
      </Button>
    );
  }
  return (
    <div ref={first} tabIndex={-1} role="group" aria-label={label} className="w-full rounded-lg border-[1.5px] p-3" style={{ borderColor: "var(--wr-warm-red)", background: "var(--wr-care)" }}>
      <p className="m-0">{question}</p>
      <div className="wr-btnrow" style={{ marginTop: 10 }}>
        <Button
          disabled={disabled}
          onClick={async () => {
            await onYes();
            setAsking(false);
          }}
        >
          {yes}
        </Button>
        <Button variant="outline" onClick={() => setAsking(false)}>
          Keep it
        </Button>
      </div>
    </div>
  );
}

/** Copy text to the clipboard, with a fallback for browsers that refuse. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the old way */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

/** A link with Copy, and Share when the phone can. `shown` is the address, `note` goes in the share message. */
export function LinkActions({ url, shareTitle, shareText, label }: { url: string; shareTitle: string; shareText: string; label: string }) {
  const [said, setSaid] = useState("");
  const [canShare, setCanShare] = useState(false);
  useEffect(() => setCanShare(typeof navigator !== "undefined" && typeof navigator.share === "function"), []);
  return (
    <div>
      <div className="wr-btnrow" style={{ marginTop: 8 }}>
        <Button
          variant="outline"
          onClick={async () => setSaid((await copyText(url)) ? "Copied. Paste it into a message." : "Your browser would not copy it. Press and hold the address to copy it.")}
        >
          Copy {label}
        </Button>
        {canShare ? (
          <Button
            variant="outline"
            onClick={async () => {
              try {
                await navigator.share({ title: shareTitle, text: shareText, url });
              } catch {
                /* closed without sharing */
              }
            }}
          >
            Share
          </Button>
        ) : null}
      </div>
      <p className="wr-hint" role="status" style={{ margin: "6px 0 0", minHeight: "1.4em" }}>
        {said}
      </p>
    </div>
  );
}

/** A number with a minus and a plus, each a real button of at least 44 px. */
export function Stepper({ label, value, min = 1, max, onChange }: { label: string; value: number; min?: number; max: number; onChange: (n: number) => void }) {
  const clamp = (n: number) => Math.max(min, Math.min(max, n));
  return (
    <div role="group" aria-label={label} className="flex items-center gap-3">
      <Button variant="outline" aria-label={`One fewer`} disabled={value <= min} onClick={() => onChange(clamp(value - 1))} className="!px-3">
        <Minus aria-hidden size={18} />
      </Button>
      <output aria-live="polite" className="min-w-[3ch] text-center text-2xl font-medium">
        {value}
      </output>
      <Button variant="outline" aria-label={`One more`} disabled={value >= max} onClick={() => onChange(clamp(value + 1))} className="!px-3">
        <Plus aria-hidden size={18} />
      </Button>
    </div>
  );
}

/** A thin bar, for show. The words next to it say the same thing. */
export function MiniBar({ value, max }: { value: number; max: number }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div aria-hidden className="h-2 w-full overflow-hidden rounded-full" style={{ background: "#EFE6D0" }}>
      <div className="h-2 rounded-full" style={{ width: `${pct}%`, background: "var(--wr-leaf)" }} />
    </div>
  );
}

/** The couple's "where to find it" note: plain text, with web addresses as links that pass no referrer. */
export function FindIt({ note }: { note: string }) {
  return (
    <>
      {findItParts(note).map((p, i) =>
        "href" in p ? (
          <a key={i} href={p.href} target="_blank" rel="noopener noreferrer nofollow ugc" style={{ color: "var(--wr-forest)", textDecoration: "underline", overflowWrap: "anywhere" }}>
            {p.text}
            <NewTab />
          </a>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}

/** What a guest typed, as plain text with its line breaks kept. */
export function Plain({ children, className, style }: { children: string; className?: string; style?: React.CSSProperties }) {
  return (
    <span className={className} style={{ whiteSpace: "pre-line", overflowWrap: "anywhere", ...style }}>
      {children}
    </span>
  );
}

/**
 * The seed held before it is planted, told as the books' teaching with its
 * book, chapter and page. It makes no claim about what the plant does for anyone.
 */
export function SeedNote({ kind, className }: { kind: SeedKind; className?: string }) {
  return (
    <span className={className} data-seed-line={kind} style={{ display: "block" }}>
      {seedLine(kind)}
      <span className="wr-hint" style={{ display: "block", marginTop: 4 }}>
        {SEED.title}: {SEED.source}
      </span>
    </span>
  );
}

/** Remember a name on this phone, so a guest types it once. */
export function useRememberedName(): [string, (v: string) => void] {
  const [name, setName] = useState("");
  useEffect(() => {
    try {
      setName(window.localStorage.getItem("wr-guest-name") ?? "");
    } catch {
      /* private window: just start empty */
    }
  }, []);
  const set = (v: string) => {
    setName(v);
    try {
      window.localStorage.setItem("wr-guest-name", v);
    } catch {
      /* not saved, and that is fine */
    }
  };
  return [name, set];
}
