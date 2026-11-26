/** @jsxRuntime automatic @jsxImportSource react */
/*
 * Small pieces the journey screens share: a link you can copy and share,
 * and a few words for the compass. They live here so the story, the
 * elders and the settings stages say the same thing the same way.
 */

import { useId, useState, type ReactNode } from "react";
import { Check as Tick, Copy, Share2 } from "lucide-react";
import { Button } from "@/components/wedding/kit";
import { COMPASS, type Compass } from "@shared/wedding/types";

export const COMPASS_WORD: Record<Compass, string> = {
  N: "north",
  NE: "northeast",
  E: "east",
  SE: "southeast",
  S: "south",
  SW: "southwest",
  W: "west",
  NW: "northwest",
};
export const COMPASS_OPTIONS = COMPASS.map((c) => ({ value: c, label: COMPASS_WORD[c][0].toUpperCase() + COMPASS_WORD[c].slice(1) }));

/** Copy `text` to the clipboard. Resolves false when the browser refuses. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export interface LinkBoxProps {
  /** what this link is, such as "Your private link" */
  title: string;
  /** a plain line about what it does */
  note?: string;
  /** the full address */
  url: string;
  /** a message for the Share sheet */
  shareText?: string;
  /** buttons after Copy and Share (for example "Replace this link") */
  extra?: ReactNode;
}

/** A link shown in full, with Copy and (when the phone can) Share. */
export function LinkBox({ title, note, url, shareText, extra }: LinkBoxProps) {
  const [state, setState] = useState<"" | "copied" | "select">("");
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const id = `lb${useId().replace(/:/g, "")}`;

  const copy = async () => {
    const ok = await copyText(url);
    if (!ok) {
      const el = document.getElementById(id) as HTMLInputElement | null;
      el?.focus();
      el?.select();
    }
    setState(ok ? "copied" : "select");
    window.setTimeout(() => setState(""), 4000);
  };

  return (
    <div className="mt-4">
      <label className="wr-label" htmlFor={id}>
        {title}
      </label>
      {note ? <p className="wr-hint mt-1">{note}</p> : null}
      <input id={id} className="wr-input mt-2 text-sm" style={{ fontFamily: "var(--wr-mono)" }} readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
      <div className="wr-btnrow mt-2">
        <Button variant="outline" onClick={copy} aria-label={`Copy ${title.toLowerCase()}`}>
          {state === "copied" ? <Tick aria-hidden size={16} /> : <Copy aria-hidden size={16} />}
          Copy
        </Button>
        {canShare ? (
          <Button
            variant="outline"
            aria-label={`Share ${title.toLowerCase()}`}
            onClick={() => {
              void navigator.share({ title, text: shareText, url }).catch(() => {});
            }}
          >
            <Share2 aria-hidden size={16} />
            Share
          </Button>
        ) : null}
        {extra}
      </div>
      <p className="wr-hint mt-1" role="status" aria-live="polite">
        {state === "copied" ? "Copied." : state === "select" ? "Your phone would not copy it. The link is selected, so you can copy it by hand." : ""}
      </p>
    </div>
  );
}

/** The honest line shown wherever the sample shows a link. */
export const SAMPLE_LINKS_NOTE = "This is the sample, so it has no real links. In your own wedding, this is where they would be.";
