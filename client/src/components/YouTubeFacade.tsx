/*
 * A YouTube video that loads nothing from YouTube until you press play:
 * just a thumbnail and a play button, then the privacy-enhanced embed.
 */

import { useEffect, useRef, useState } from "react";
import { Play } from "lucide-react";

export default function YouTubeFacade({
  id,
  title,
  className = "",
  hd = false,
}: {
  id: string;
  title: string;
  className?: string;
  /** use the full-size 16:9 thumbnail instead of the small letterboxed one */
  hd?: boolean;
}) {
  const [playing, setPlaying] = useState(false);
  // not every video has the full-size picture: fall back to the small one
  const [noHd, setNoHd] = useState(false);
  const big = hd && !noHd;
  const player = useRef<HTMLIFrameElement>(null);
  // the play button is gone once pressed: keyboard focus moves to the player that replaced it, once
  useEffect(() => {
    if (playing) player.current?.focus();
  }, [playing]);
  if (playing) {
    return (
      <iframe
        ref={player}
        src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`}
        title={title}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
        className={`w-full h-full ${className}`}
      />
    );
  }
  return (
    <button
      type="button"
      onClick={() => setPlaying(true)}
      aria-label={`Play video: ${title}`}
      className={`group relative block w-full h-full bg-[#24261d] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-[-3px] focus-visible:outline-[#2f5236] ${className}`}
    >
      <img
        src={`https://i.ytimg.com/vi/${id}/${big ? "maxresdefault" : "hqdefault"}.jpg`}
        alt=""
        loading="lazy"
        decoding="async"
        width={big ? 1280 : 480}
        height={big ? 720 : 360}
        onError={() => setNoHd(true)}
        // a video without the full-size picture answers with a 120 px grey stand-in, which still loads
        onLoad={(e) => { if (e.currentTarget.naturalWidth <= 120) setNoHd(true); }}
        className="absolute inset-0 w-full h-full object-cover opacity-90 group-hover:opacity-100 transition-opacity"
      />
      <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center w-14 h-14 md:w-16 md:h-16 rounded-full bg-[#2f5236] text-[#f8f2e3] border-[1.5px] border-[#f8f2e3] shadow-lg group-hover:scale-105 transition-transform">
        <Play className="w-6 h-6 ml-1" fill="currentColor" aria-hidden="true" />
      </span>
    </button>
  );
}
