// A counting semaphore per provider, so this process never runs more calls
// at once than a provider's plan allows. Waiters go in first come, first served.

type Waiter = { grant: () => void; reject: (err: unknown) => void };

export class Semaphore {
  private readonly held = new Map<string, number>();
  private readonly queues = new Map<string, Waiter[]>();

  active(name: string): number {
    return this.held.get(name) ?? 0;
  }

  waiting(name: string): number {
    return this.queues.get(name)?.length ?? 0;
  }

  /** Resolves with a release function once a slot is free. Releasing twice does nothing. */
  acquire(name: string, limit: number, signal?: AbortSignal): Promise<() => void> {
    signal?.throwIfAborted();
    const release = this.releaser(name);
    if (this.active(name) < Math.max(1, limit)) {
      this.held.set(name, this.active(name) + 1);
      return Promise.resolve(release);
    }
    return new Promise((resolve, reject) => {
      const queue = this.queues.get(name) ?? [];
      this.queues.set(name, queue);
      const onAbort = () => {
        const i = queue.indexOf(waiter);
        if (i >= 0) queue.splice(i, 1);
        reject(signal?.reason);
      };
      const waiter: Waiter = {
        grant: () => {
          signal?.removeEventListener("abort", onAbort);
          resolve(release);
        },
        reject,
      };
      queue.push(waiter);
      signal?.addEventListener("abort", onAbort, { once: true });
    });
  }

  private releaser(name: string): () => void {
    let done = false;
    return () => {
      if (done) return;
      done = true;
      const next = this.queues.get(name)?.shift();
      // The slot passes straight to the next waiter; the count stays the same.
      if (next) next.grant();
      else this.held.set(name, Math.max(0, this.active(name) - 1));
    };
  }
}
