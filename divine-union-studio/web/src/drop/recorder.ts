// The voice brief's recorder: MediaRecorder with the first type the browser
// takes. Safari writes audio/mp4 (AAC) since iOS 14.5 and WebM/Opus since 18.4.

const TYPES = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"];
/** A brief longer than this stops by itself. */
export const MAX_BRIEF_MS = 10 * 60_000;

export function recordingType(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  return TYPES.find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
}

export type Recording = { stop(): Promise<Blob>; cancel(): void; startedAt: number };

/** Starts recording; the microphone is asked for the first time. */
export async function startRecording(onAutoStop: (blob: Blob) => void): Promise<Recording> {
  const type = recordingType();
  if (type === null) throw new Error("This browser can't record. Type the brief instead.");
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
  const chunks: Blob[] = [];
  recorder.addEventListener("dataavailable", (e) => {
    if (e.data.size) chunks.push(e.data);
  });
  const stopped = new Promise<Blob>((resolve) => {
    recorder.addEventListener("stop", () => {
      for (const track of stream.getTracks()) track.stop();
      resolve(new Blob(chunks, { type: recorder.mimeType || type || "audio/mp4" }));
    });
  });
  recorder.start(1000);
  const timer = setTimeout(() => {
    if (recorder.state !== "inactive") recorder.stop();
    void stopped.then(onAutoStop);
  }, MAX_BRIEF_MS);
  return {
    startedAt: Date.now(),
    stop: () => {
      clearTimeout(timer);
      if (recorder.state !== "inactive") recorder.stop();
      return stopped;
    },
    cancel: () => {
      clearTimeout(timer);
      if (recorder.state !== "inactive") recorder.stop();
    },
  };
}
