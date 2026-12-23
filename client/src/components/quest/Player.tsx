/*
 * Plays a voice note back. A browser writes no length into a file it has just
 * recorded, so its player would show no end and a bar that lies. A jump past
 * the end makes it work the real length out; then it goes back to the start.
 */

import { useRef } from "react";

export default function Player({ url, label }: { url: string; label: string }) {
  const measuring = useRef(false);
  return (
    <audio
      controls
      src={url}
      aria-label={label}
      preload="metadata"
      onLoadedMetadata={(e) => {
        if (e.currentTarget.duration !== Infinity) return;
        measuring.current = true;
        e.currentTarget.currentTime = 1e7;
      }}
      onDurationChange={(e) => {
        if (!measuring.current || e.currentTarget.duration === Infinity) return;
        measuring.current = false;
        e.currentTarget.currentTime = 0;
      }}
    />
  );
}
