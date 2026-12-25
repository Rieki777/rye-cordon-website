/*
 * A YouTube video that loads nothing from YouTube until you press play:
 * just a still and a play button, then the privacy-enhanced embed.
 */

import { useEffect, useRef, useState } from "react";
import { Play } from "lucide-react";

/** which of YouTube's own stills to ask for: hq is 480 wide and letterboxed, sd 640, max the full 16:9 picture */
type Still = "hq" | "sd" | "max";
const FILE: Record<Still, { name: string; w: number; h: number }> = {
  hq: { name: "hqdefault", w: 480, h: 360 },
  sd: { name: "sddefault", w: 640, h: 480 },
  max: { name: "maxresdefault", w: 1280, h: 720 },
};

export default function YouTubeFacade({
  id,
  title,
  className = "",
  hd = false,
  still = hd ? "max" : "hq",
}: {
  id: string;
  title: string;
  className?: string;
  /** use the full-size 16:9 still instead of the small letterboxed one */
  hd?: boolean;
  still?: Still;
}) {
  const [playing, setPlaying] = useState(false);
  // not every video has the larger pictures: fall back to the small one
  const [small, setSmall] = useState(false);
  const pic = FILE[small ? "hq" : still];
  const player = useRef<HTMLIFrameElement>(null);
  // the play button is gone once pressed: keyboard focus moves to the player that replaced it, once
  useEffect(() => {
    if (playing) player.current?.focus();
  }, [playing]);
  if (playing) {
    return (
      <iframe
        ref={player}
        src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1`}
        title={title}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
        allowFullScreen
        className={`w-full h-full ${className}`}
      />
    );
  }
  return (
    <button type="button" onClick={() => setPlaying(true)} aria-label={`Play video: ${title}`} className={`yt ${className}`}>
      <img
        src={`https://i.ytimg.com/vi/${id}/${pic.name}.jpg`}
        alt=""
        loading="lazy"
        decoding="async"
        width={pic.w}
        height={pic.h}
        onError={() => setSmall(true)}
        // a video without the larger picture answers with a 120 px grey stand-in, which still loads
        onLoad={(e) => {
          if (e.currentTarget.naturalWidth <= 120) setSmall(true);
        }}
      />
      <span className="yt-play">
        <Play fill="currentColor" aria-hidden="true" />
      </span>
    </button>
  );
}
