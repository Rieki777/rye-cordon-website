// Holds the screen on while uploads run (Screen Wake Lock API: Safari 16.4+,
// home-screen apps since iOS 18.4). A lock is dropped whenever the page is
// hidden, so it is taken again when the page comes back.

export class ScreenLock {
  private sentinel: WakeLockSentinel | null = null;
  private wanted = false;

  constructor() {
    if (typeof document === "undefined") return;
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && this.wanted) void this.take();
    });
  }

  /** True where the browser has the API. */
  static get supported(): boolean {
    return typeof navigator !== "undefined" && "wakeLock" in navigator;
  }

  /** Hold (true) or let go (false). */
  set(on: boolean): void {
    this.wanted = on;
    if (on) void this.take();
    else void this.drop();
  }

  private async take(): Promise<void> {
    if (!ScreenLock.supported || this.sentinel || document.visibilityState !== "visible") return;
    try {
      const sentinel = await navigator.wakeLock.request("screen");
      this.sentinel = sentinel;
      sentinel.addEventListener("release", () => {
        if (this.sentinel === sentinel) this.sentinel = null;
      });
    } catch {
      // Low power mode or a denied request: the banner still says to keep the page open.
    }
  }

  private async drop(): Promise<void> {
    const s = this.sentinel;
    this.sentinel = null;
    await s?.release().catch(() => undefined);
  }
}
