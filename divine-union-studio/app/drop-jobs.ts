// The drop page's housekeeping job (M1 1.1), multipart_sweep, on the api role:
// once an hour, multiparts idle for 2 days are aborted, drafts idle for 7
// are dropped (Rye hears once), and brief notes still owed are written.
import { ensureJob } from "../shared/jobs.ts";
import type { OrderDeps } from "../shared/orders.ts";
import { sweepOrders } from "../shared/orders.ts";
import type { Ctx, Deps } from "./context.ts";
import type { JobSpec } from "./worker.ts";

export const SWEEP_EVERY_MS = 60 * 60_000;

/** What the orders module needs, from the app's deps. */
export const orderDepsOf = (deps: Pick<Deps, "db" | "blobs" | "multipart" | "messenger">): OrderDeps => ({
  db: deps.db,
  blobs: deps.blobs,
  multipart: deps.multipart,
  messenger: deps.messenger,
});

export const multipartSweepSpec: JobSpec = {
  kind: "multipart_sweep",
  schedule: (ctx: Ctx) => ensureJob(ctx.deps.db, { kind: "multipart_sweep", subject: "all" }),
  run: async (ctx) => {
    const r = await sweepOrders(orderDepsOf(ctx.deps));
    return { rerun: new Date(Date.now() + SWEEP_EVERY_MS), worked: r.aborted + r.killed.length + r.briefNotes > 0 };
  },
};
