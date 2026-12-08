// The frame on screen, for the player and the feed (M1 1.7). With
// requestVideoFrameCallback the frame comes from each painted frame's
// mediaTime; without it, from currentTime on timeupdate and seeked.
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { clampFrame, frameAt, frameDuring, seekTime } from "./frame.ts";

export type FrameClock = { fps: number; frames: number; startTime: number };

export function useFrame(ref: RefObject<HTMLVideoElement | null>, clock: FrameClock | null) {
  const [frame, setFrame] = useState(0);
  const current = useRef(0);
  const set = useCallback((f: number) => {
    current.current = f;
    setFrame(f);
  }, []);

  useEffect(() => {
    const video = ref.current;
    if (!video || !clock) return;
    const { fps, startTime } = clock;
    if (typeof video.requestVideoFrameCallback === "function") {
      let handle = 0;
      const tick = (_now: number, meta: VideoFrameCallbackMetadata) => {
        set(frameAt(meta.mediaTime, fps, startTime));
        handle = video.requestVideoFrameCallback(tick);
      };
      handle = video.requestVideoFrameCallback(tick);
      return () => video.cancelVideoFrameCallback(handle);
    }
    const on = () => set(frameDuring(video.currentTime, fps, startTime));
    video.addEventListener("timeupdate", on);
    video.addEventListener("seeked", on);
    return () => {
      video.removeEventListener("timeupdate", on);
      video.removeEventListener("seeked", on);
    };
  }, [ref, clock, set]);

  /** Shows this frame, paused: seeks to its middle. */
  const seek = useCallback(
    (f: number) => {
      const video = ref.current;
      if (!clock) return;
      const to = clampFrame(f, clock.frames);
      if (video) {
        video.pause();
        video.currentTime = seekTime(to, clock.fps, clock.startTime);
      }
      set(to);
    },
    [ref, clock, set],
  );

  const step = useCallback((delta: number) => seek(current.current + delta), [seek]);

  return { frame, seek, step, current };
}
