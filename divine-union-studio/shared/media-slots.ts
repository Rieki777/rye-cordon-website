// H7: one process-wide limit on heavy media work. Each kind's own concurrency
// (JOB_CONCURRENCY) still applies, but on top of it every heavy job in this
// process takes one of MEDIA_SLOTS slots, so a single 6 GB service (ROLE=all)
// never runs a mezzanine, a normalize, two variant encodes and a Chrome
// overlay at once.
//
// Measured peaks (QA, 2026-11-19): mezz 1.5 GB on a 4K HLG clip, normalize's
// proxy 1.0 GB, a variant encode about 630 MB, the review proxy 450 MB, each
// Chrome kind (graphics, cover) under 0.9 GB. Two slots on ROLE=all: the worst
// pair is two mezz at 3.0 GB, plus about 1 GB for the app and the Bot API
// server, under 4.5 GB of the 6. Four on an 8 GB render service.
//
// The job loops take a slot before they claim (tryAcquire), so a heavy kind
// whose slots are full leaves its jobs queued for another replica instead of
// holding them. Other code takes one around its own heavy step:
//
//   import { withMediaSlot } from "../shared/media-slots.ts";
//   await withMediaSlot("whisper", () => runWhisper(file), signal);
//
// withMediaSlot waits for a free slot (in arrival order) and always gives it
// back, also when fn throws or the signal aborts the wait.
import type { JobKind } from "./jobs.ts";

/** The job kinds that take a slot: everything that decodes or encodes video, runs Chrome, or reads finished files whole. */
export const HEAVY_KINDS: ReadonlySet<JobKind> = new Set<JobKind>([
  "cut",
  "mezz",
  "normalize",
  "analyze",
  "enhance_picture",
  "enhance_voice",
  "render_variant",
  "graphics",
  "cover",
  "qc",
  "package_zip",
]);

export type Release = () => void;

export class MediaSlots {
  private size: number;
  private used = 0;
  private readonly queue: { resolve: (r: Release) => void; label: string }[] = [];
  /** What holds a slot now, for /status and logs. */
  readonly holders = new Map<number, string>();
  private nextId = 1;

  constructor(size: number) {
    this.size = Math.max(1, size);
  }

  get capacity(): number {
    return this.size;
  }

  get inUse(): number {
    return this.used;
  }

  get waiting(): number {
    return this.queue.length;
  }

  /** Sets the slot count (boot, from config). Waiters get any slots it frees. */
  resize(size: number): void {
    this.size = Math.max(1, size);
    this.pump();
  }

  private grant(label: string): Release {
    this.used++;
    const id = this.nextId++;
    this.holders.set(id, label);
    let done = false;
    return () => {
      if (done) return;
      done = true;
      this.used--;
      this.holders.delete(id);
      this.pump();
    };
  }

  private pump(): void {
    while (this.used < this.size && this.queue.length) {
      const next = this.queue.shift()!;
      next.resolve(this.grant(next.label));
    }
  }

  /** A slot now, or null when all are taken (or someone is already waiting for one). */
  tryAcquire(label: string): Release | null {
    if (this.used >= this.size || this.queue.length) return null;
    return this.grant(label);
  }

  /** Waits for a slot, in arrival order. Rejects if the signal aborts first. */
  acquire(label: string, signal?: AbortSignal): Promise<Release> {
    const now = this.tryAcquire(label);
    if (now) return Promise.resolve(now);
    if (signal?.aborted) return Promise.reject(signal.reason ?? new Error("aborted"));
    return new Promise<Release>((resolve, reject) => {
      const entry = {
        label,
        resolve: (r: Release) => {
          signal?.removeEventListener("abort", onAbort);
          resolve(r);
        },
      };
      const onAbort = () => {
        const i = this.queue.indexOf(entry);
        if (i >= 0) this.queue.splice(i, 1);
        reject(signal?.reason ?? new Error("aborted"));
      };
      signal?.addEventListener("abort", onAbort, { once: true });
      this.queue.push(entry);
    });
  }
}

/** This process's slots. app/main.ts sizes them from config (MEDIA_SLOTS) at boot. */
export const mediaSlots = new MediaSlots(2);

/** Runs fn holding one of this process's media slots, waiting for one if all are taken. */
export async function withMediaSlot<T>(label: string, fn: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  const release = await mediaSlots.acquire(label, signal);
  try {
    return await fn();
  } finally {
    release();
  }
}
