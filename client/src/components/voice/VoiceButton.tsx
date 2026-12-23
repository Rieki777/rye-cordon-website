/*
 * "Hear me": plays Rye's narration for one character. Only one plays at a time
 * across the page, and a thin ring fills as it plays.
 */

import { useEffect, useRef, useState } from "react";
import { Pause, Volume2 } from "lucide-react";
import type { Voice } from "./useVoices";
import "@/styles/contact.css";

let current: HTMLAudioElement | null = null;

export default function VoiceButton({ voice, name, className = "" }: { voice: Voice; name: string; className?: string }) {
  const el = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [p, setP] = useState(0);

  useEffect(() => () => el.current?.pause(), []);

  const toggle = () => {
    if (!el.current) {
      const a = new Audio(voice.url);
      a.preload = "auto";
      a.addEventListener("timeupdate", () => setP(Math.min(1, a.currentTime / Math.max(1, voice.seconds))));
      a.addEventListener("play", () => setPlaying(true));
      a.addEventListener("pause", () => setPlaying(false));
      a.addEventListener("ended", () => {
        setPlaying(false);
        setP(0);
      });
      el.current = a;
    }
    const a = el.current;
    if (a.paused) {
      if (current && current !== a) current.pause();
      current = a;
      void a.play().catch(() => setPlaying(false));
    } else a.pause();
  };

  const secs = Math.round(voice.seconds);
  return (
    <button
      type="button"
      onClick={toggle}
      className={`voice-btn ${playing ? "is-playing" : ""} ${className}`}
      style={{ ["--p" as string]: `${p * 360}deg` }}
      aria-label={playing ? `Pause my voice as ${name}` : `Hear me as ${name}, ${secs} seconds`}
      aria-pressed={playing}
    >
      <span className="voice-ring" aria-hidden="true">
        {playing ? <Pause className="w-3.5 h-3.5" fill="currentColor" /> : <Volume2 className="w-3.5 h-3.5" />}
      </span>
      <span className="voice-t" aria-hidden="true">
        {playing ? "listening" : `hear me · ${secs}s`}
      </span>
    </button>
  );
}
