/*
 * Plays a voice note back. A browser writes no length into a file it has just
 * recorded, so its player would show no end and a bar that lies. A jump past
 * the end makes it work the real length out; then it goes back to the start.
 * Firefox can't be made to, so there the length is written under the player.
 */

import { useEffect, useRef, useState } from "react";

export default function Player({ url, length }: { url: string; /** "0:42", as I timed it */ length: string }) {
  const measuring = useRef(false);
  const wait = useRef(0);
  const [unknown, setUnknown] = useState(false);
  useEffect(() => () => window.clearTimeout(wait.current), []);
  return (
    <>
      <audio
        controls
        src={url}
        aria-label={`Your recording, ${length}`}
        preload="metadata"
        onLoadedMetadata={(e) => {
          if (e.currentTarget.duration !== Infinity) return;
          measuring.current = true;
          e.currentTarget.currentTime = 1e7;
          wait.current = window.setTimeout(() => setUnknown(measuring.current), 1200);
        }}
        onDurationChange={(e) => {
          if (!measuring.current || e.currentTarget.duration === Infinity) return;
          measuring.current = false;
          setUnknown(false);
          e.currentTarget.currentTime = 0;
        }}
      />
      {unknown && <p className="ct-hint">{length} long</p>}
    </>
  );
}
