// How long a piece of audio or video really is, from ffprobe on this machine,
// so a per-minute call (voice isolation, Auphonic) is priced at the file's
// length and not at whatever the caller guessed. Used only for files we
// hold in R2, through their presigned link.
import { execFile } from "node:child_process";

export type ProbeDuration = (url: string, signal: AbortSignal) => Promise<number>;

export const ffprobeDuration: ProbeDuration = (url, signal) =>
  new Promise((resolve, reject) => {
    execFile(
      "ffprobe",
      ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", url],
      { timeout: 60_000, signal, windowsHide: true },
      (err, stdout) => {
        if (err) return reject(err);
        const sec = Number(String(stdout).trim());
        if (!Number.isFinite(sec) || sec <= 0) return reject(new Error(`ffprobe gave no length (${String(stdout).trim().slice(0, 40)})`));
        resolve(sec);
      },
    );
  });
