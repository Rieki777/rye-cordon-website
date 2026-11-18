// Compare: 2 to 4 videos on one clock (M1 1.7). The first leads; on each of
// its frames the others are pulled to it when they drift more than a frame.
// Used for hook variants and an enhanced window's before and after; a pick
// is the caller's to record.
import { useEffect, useRef, useState } from "react";
import { Button } from "../ui/index.tsx";
import type { MediaView } from "./types.ts";

export type CompareItem = { key: string; label: string; media: MediaView };

export function Compare({ items, picked, onPick, pickLabel = "Use this one" }: { items: CompareItem[]; picked?: string | null; onPick?: (key: string) => void; pickLabel?: string }) {
  const refs = useRef<(HTMLVideoElement | null)[]>([]);
  const [playing, setPlaying] = useState(false);
  const shown = items.slice(0, 4);
  const fps = shown[0]?.media.fps ?? 30;

  useEffect(() => {
    const lead = refs.current[0];
    if (!lead) return;
    const follow = () => {
      const t = lead.currentTime;
      for (const v of refs.current.slice(1)) {
        if (!v) continue;
        if (Math.abs(v.currentTime - t) > 1 / fps) v.currentTime = t;
      }
    };
    let handle = 0;
    if (typeof lead.requestVideoFrameCallback === "function") {
      const tick = () => {
        follow();
        handle = lead.requestVideoFrameCallback(tick);
      };
      handle = lead.requestVideoFrameCallback(tick);
      return () => lead.cancelVideoFrameCallback(handle);
    }
    lead.addEventListener("timeupdate", follow);
    lead.addEventListener("seeked", follow);
    return () => {
      lead.removeEventListener("timeupdate", follow);
      lead.removeEventListener("seeked", follow);
    };
  }, [shown.map((s) => s.key).join(","), fps]);

  const toggle = () => {
    const next = !playing;
    setPlaying(next);
    for (const v of refs.current) {
      if (!v) continue;
      if (next) void v.play().catch(() => undefined);
      else v.pause();
    }
  };
  const restart = () => {
    for (const v of refs.current) if (v) v.currentTime = 0;
  };

  return (
    <div className="rr-compare">
      <div className={`rr-compare-grid rr-compare-${shown.length}`}>
        {shown.map((it, i) => (
          <figure key={it.key} className={`rr-compare-cell${picked === it.key ? " rr-picked" : ""}`}>
            <video
              ref={(el) => {
                refs.current[i] = el;
              }}
              src={it.media.url}
              poster={it.media.poster ?? undefined}
              playsInline
              muted={i > 0}
              preload="metadata"
            />
            <figcaption>
              <span>{it.label}</span>
              {onPick ? (
                <Button variant={picked === it.key ? "primary" : "ghost"} aria-pressed={picked === it.key} onClick={() => onPick(it.key)}>
                  {picked === it.key ? "Picked" : pickLabel}
                </Button>
              ) : null}
            </figcaption>
          </figure>
        ))}
      </div>
      <div className="rr-row">
        <Button variant="primary" onClick={toggle}>
          {playing ? "Pause all" : "Play all"}
        </Button>
        <Button onClick={restart}>From the top</Button>
        <span className="rr-faint">Sound from the first; the rest follow its clock.</span>
      </div>
    </div>
  );
}
