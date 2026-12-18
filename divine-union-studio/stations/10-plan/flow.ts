// The order flow (M1 plan 2.5): the steps an order and each of its pieces go
// through, and the registry every package plugs its steps into. WP 1.2 owns
// this file; later packages add registerStep() calls in their own blocks.
//
// A driver run (the order_advance and piece_advance jobs, app/order-jobs.ts)
// walks the groups in order from the first one not finished:
// - a step nobody registered passes through, with one log line;
// - a registered step that is done passes;
// - a registered step that is not done enqueues its jobs as children of the
//   driver job, which then waits for them (fan-in through pending_children);
// - a group whose steps' jobs already exist elsewhere makes the driver look
//   again later.
// Steps in one group start together; the next group waits for all of them.
import type { Ctx } from "../../app/context.ts";
import { enqueue, type JobKind, type NewJob } from "../../shared/jobs.ts";
import { mediaOrderSteps } from "../09-normalize/steps.ts";
import { renderSteps } from "../14-render/steps.ts";
// M1 1.6b: package
import { packageSteps } from "../16-package/steps.ts";

export const ORDER_STEPS = ["normalize", "transcribe", "analyze", "sync", "plan"] as const;
export const PIECE_STEPS = [
  "mine",
  "direct",
  "enhance",
  "render_master",
  "qc_master",
  "critic",
  "render_variants",
  "qc_variants",
  "package",
  "review",
] as const;
export type OrderStep = (typeof ORDER_STEPS)[number];
export type PieceStep = (typeof PIECE_STEPS)[number];
export type Step = OrderStep | PieceStep;

/** The order's steps run one at a time (normalize and analyze are per source inside their step). */
export const ORDER_GROUPS: readonly (readonly OrderStep[])[] = ORDER_STEPS.map((s) => [s]);
/** direct and enhance run side by side; render_master waits on both. */
export const PIECE_GROUPS: readonly (readonly PieceStep[])[] = [
  ["mine"],
  ["direct", "enhance"],
  ["render_master"],
  ["qc_master"],
  ["critic"],
  ["render_variants"],
  ["qc_variants"],
  ["package"],
  ["review"],
];

/** What a step sees: the app, the order, the piece (piece steps), and the driver job its jobs hang under. */
export type StepCtx = { ctx: Ctx; orderId: string; pieceId: string | null; driverJobId: string | null };

export type StepDef = {
  /** The job kind the step's work runs as. */
  kind: JobKind;
  /** The jobs to start when the step is not done. Empty: its jobs are made elsewhere (a stage's own scheduler). */
  enqueue(s: StepCtx): Promise<NewJob[]>;
  done(s: StepCtx): Promise<boolean>;
  /** Why the step can't finish (a source failed), or null. The driver fails the order or piece with it. */
  failed?(s: StepCtx): Promise<string | null>;
};

export class StepRegistry {
  private readonly steps = new Map<Step, StepDef>();

  register(step: Step, def: StepDef): void {
    if (this.steps.has(step)) throw new Error(`step ${step} is already registered`);
    this.steps.set(step, def);
  }

  get(step: Step): StepDef | undefined {
    return this.steps.get(step);
  }

  has(step: Step): boolean {
    return this.steps.has(step);
  }
}

/** The registry the running app uses. Tests make their own. */
export const FLOW = new StepRegistry();

/** Adds a step to the running app's flow. Each package registers in its own block. */
export const registerStep = (step: Step, def: StepDef): void => FLOW.register(step, def);

// M1 1.3: normalize, analyze and sync (stations/09-normalize/steps.ts). The
// piece step `enhance` (stations/13-enhance/steps.ts) registers in
// app/order-jobs.ts beside 1.4's steps: it reads the moments mining picked.
for (const [step, def] of mediaOrderSteps()) registerStep(step, def);

// M1 1.5: render_master and render_variants (stations/14-render/steps.ts).
for (const [step, def] of renderSteps()) registerStep(step, def);
// M1 1.6b: package (stations/16-package/steps.ts). PIECE_GROUPS runs it after
// 1.8's qc_variants and before 1.7's review, whatever order steps register in.
for (const [step, def] of packageSteps()) registerStep(step, def);

export type Advance =
  /** Every group is done or skipped. */
  | { state: "finished" }
  /** Jobs were started under the driver: wait for them. at: the first step not done. */
  | { state: "children"; at: Step; created: number }
  /** The group's jobs exist already, or are made elsewhere: look again later. */
  | { state: "waiting"; at: Step }
  /** A step can't finish. */
  | { state: "failed"; at: Step; error: string };

export type AdvanceOptions = { log?: (line: string) => void; now?: Date };

/**
 * One walk over the groups. Each unregistered step is logged once a walk
 * ("step critic not built, skipped"). Child jobs carry the driver job as
 * their parent, so the driver can wait for them.
 */
export async function advance<S extends Step>(
  registry: StepRegistry,
  groups: readonly (readonly S[])[],
  s: StepCtx,
  opts: AdvanceOptions = {},
): Promise<Advance> {
  const log = opts.log ?? ((line: string) => console.log(line));
  for (const group of groups) {
    let pending: Step | null = null;
    let created = 0;
    for (const step of group) {
      const def = registry.get(step);
      if (!def) {
        log(`step ${step} not built, skipped`);
        continue;
      }
      if (await def.done(s)) continue;
      const why = (await def.failed?.(s)) ?? null;
      if (why) return { state: "failed", at: step, error: why };
      pending ??= step;
      for (const job of await def.enqueue(s)) {
        const res = await enqueue(s.ctx.deps.db, { ...job, parentId: s.driverJobId }, opts.now);
        if (res.created) created++;
      }
    }
    if (pending === null) continue;
    return created > 0 ? { state: "children", at: pending, created } : { state: "waiting", at: pending };
  }
  return { state: "finished" };
}
