// Frame math for the review room's player (M1 1.7). Proxies are constant
// frame rate with a keyframe each second (1.5), so a frame is a time.
//
//   frame = round((mediaTime - start) * fps)   mediaTime from requestVideoFrameCallback
//   seek  = start + (frame + 0.5) / fps         lands inside the frame, never on its edge
//
// start is the first frame's presentation time: some MP4 encoders don't
// start at 0 (ffmpeg ticket 10380). WebKit reports mediaTime with float
// error (bug 260798), so 13.73333 at 30 fps is 411.99999 frames: rounding,
// not flooring, gives 412.

/** The frame on screen at this media time. Never below 0. */
export function frameAt(mediaTime: number, fps: number, start = 0): number {
  if (!(fps > 0) || !Number.isFinite(mediaTime)) return 0;
  return Math.max(0, Math.round((mediaTime - start) * fps));
}

/** The frame playing at a currentTime (no frame callback): the one that started at or before it. */
export function frameDuring(currentTime: number, fps: number, start = 0): number {
  if (!(fps > 0) || !Number.isFinite(currentTime)) return 0;
  // A hair of tolerance, so a time that is a frame's start by float error counts as that frame.
  return Math.max(0, Math.floor((currentTime - start) * fps + 1e-6));
}

/** Where to seek to show this frame: its middle. */
export function seekTime(frame: number, fps: number, start = 0): number {
  return start + (frame + 0.5) / fps;
}

/** A frame inside a render of `frames` frames. */
export function clampFrame(frame: number, frames: number): number {
  if (frames <= 0) return 0;
  return Math.min(frames - 1, Math.max(0, Math.round(frame)));
}

export function stepFrame(frame: number, delta: number, frames: number): number {
  return clampFrame(frame + delta, frames);
}

/** 0:13.7 for frame 412 at 30 fps (the server's timeLabel, for the page). */
export function timecode(frame: number, fps: number): string {
  const tenths = Math.floor((frame / fps) * 10 + 1e-6);
  const m = Math.floor(tenths / 600);
  const s = Math.floor((tenths % 600) / 10);
  return `${m}:${String(s).padStart(2, "0")}.${tenths % 10}`;
}

/** A frame's place along the timeline, 0 to 1. */
export const fraction = (frame: number, frames: number): number => (frames > 1 ? Math.min(1, Math.max(0, frame / (frames - 1))) : 0);
