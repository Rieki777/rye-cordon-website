// The order router (M1 1.2): the one agent run that sees more than one lane.
// It splits the brief's asks into groups, each in one lane and series, with
// the videos that feed it. Its wall: it sees the lanes' one-line
// descriptions from shared/lanes.ts and nothing read from docs/lanes/, no
// lesson and no kayfabe rule. Capped at 3 turns and $0.15.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { describeStop, runAgent, type AgentDeps } from "../../shared/agent.ts";
import type { Config } from "../../shared/config.ts";
import { plainJsonSchema } from "../../shared/contract.ts";
import { paidCallKey } from "../../shared/jobs.ts";
import { LANES, LANE_IDS, laneOf, type LaneId } from "../../shared/lanes.ts";
import type { OrderV1 } from "../../shared/order-contract.ts";
import type { TranscriptLine } from "../../shared/transcript-lines.ts";

export const ROUTE_CAPS = { maxTurns: 3, maxBudgetUsd: 0.15 } as const;

export const RouteOutput = z.object({
  groups: z.array(
    z.object({
      lane: z.enum(LANE_IDS),
      series: z.string().nullable(),
      ask: z.string().min(1),
      videos: z.array(z.number().int().min(1)),
    }),
  ),
  deferred: z.array(z.string()),
});
export type RouteOutput = z.infer<typeof RouteOutput>;
export type RouteGroup = RouteOutput["groups"][number];

export const routeJsonSchema = (): Record<string, unknown> => plainJsonSchema(RouteOutput);

export class PlanningFailed extends Error {}

/** The lanes as the router sees them: one line each, from code, never from a bible. */
export function laneRegistryLines(): string {
  return LANES.map(
    (l) => `- ${l.id}: ${l.name} (${l.tone}). Series: ${l.series.length ? l.series.join(", ") : "none"}. Usually makes: ${l.defaultFormats.join(", ")}.`,
  ).join("\n");
}

const clock = (sec: number): string => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;

/** One video as the router (and the planner) sees it. */
export function sourceSummary(s: OrderV1["sources"][number], lines: readonly TranscriptLine[]): string {
  const speech = s.duration_sec > 0 ? lines.reduce((n, l) => n + Math.max(0, l.end - l.start), 0) / s.duration_sec : 0;
  const first = lines
    .slice(0, 3)
    .map((l) => l.text.replace(/\s*\[p[\d.]+\]\s*/g, " "))
    .join(" ");
  return [
    `video ${s.n}: ${s.filename}, ${clock(s.duration_sec)}`,
    s.camera ? `camera ${s.camera}` : null,
    s.recorded_at ? `recorded ${s.recorded_at}` : null,
    `speech ${Math.round(Math.min(1, speech) * 100)}%`,
    s.sync ? `sync group ${s.sync.group}${s.sync.flagged ? " (unsure)" : ""}` : null,
    first ? `first lines: "${first.slice(0, 240)}"` : "no speech",
  ]
    .filter(Boolean)
    .join(", ");
}

/** The brief as every planning run reads it. */
export function briefText(order: OrderV1): string {
  const t = order.brief.toggles;
  return [
    order.brief.text.trim() ? `Typed: ${order.brief.text.trim()}` : "Typed: (nothing)",
    order.brief.transcript.trim() ? `Spoken: ${order.brief.transcript.trim()}` : null,
    `Toggles: shorts ${t.shorts ? "on" : "off"}, long-form ${t.longform ? "on" : "off"}, rush ${t.rush ? "on" : "off"}`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildRoutePrompt(order: OrderV1, lines: ReadonlyMap<string, readonly TranscriptLine[]>): string {
  return [
    `# Order ${order.seq}`,
    "",
    "## Rye's brief",
    briefText(order),
    "",
    `## Default lane: ${order.lane}`,
    "",
    "## Videos",
    ...order.sources.map((s) => `- ${sourceSummary(s, lines.get(s.source_id) ?? [])}`),
    "",
    "## Lanes",
    laneRegistryLines(),
  ].join("\n");
}

/** The rules zod can't say: a series of the lane, videos that exist (none means every video). */
export function checkRoute(out: RouteOutput, order: OrderV1): { route: RouteOutput; errors: string[] } {
  const errors: string[] = [];
  const known = new Set(order.sources.map((s) => s.n));
  const all = order.sources.map((s) => s.n);
  const groups = out.groups.map((g, i) => {
    const lane = laneOf(g.lane);
    if (g.series !== null && !lane.series.includes(g.series)) errors.push(`groups[${i}]: ${g.series} is not a series of ${lane.id}`);
    const videos = g.videos.filter((n) => known.has(n));
    return { ...g, videos: videos.length ? [...new Set(videos)] : all };
  });
  if (groups.length === 0) errors.push("groups is empty: every order makes at least one group");
  return { route: { groups, deferred: out.deferred }, errors };
}

export type RouteDeps = { agent: AgentDeps; config: Pick<Config, "promptsDir" | "models"> };

/** The router run, with one retry on output that fails its checks. Throws PlanningFailed. */
export async function routeOrder(
  deps: RouteDeps,
  order: OrderV1,
  lines: ReadonlyMap<string, readonly TranscriptLine[]>,
  opts: { jobKey?: string; signal?: AbortSignal } = {},
): Promise<RouteOutput> {
  const systemPrompt = await readFile(path.join(deps.config.promptsDir, "order-route.md"), "utf8");
  let prompt = buildRoutePrompt(order, lines);
  let errors: string[] = [];
  for (let attempt = 1; attempt <= 2; attempt++) {
    const res = await runAgent(deps.agent, {
      purpose: "order_route",
      sourceId: order.order_id,
      // The router reads no lane's docs; its spend is the order's default lane's.
      lane: order.lane,
      model: deps.config.models.planner,
      systemPrompt,
      prompt,
      jsonSchema: routeJsonSchema(),
      ...ROUTE_CAPS,
      signal: opts.signal,
      ...(opts.jobKey ? { idempotencyKey: paidCallKey(opts.jobKey, `route-${attempt}`) } : {}),
    });
    if (res.outcome !== "success") throw new PlanningFailed(`the order router stopped: ${describeStop(res)}`);
    const parsed = RouteOutput.safeParse(res.output);
    if (parsed.success) {
      const checked = checkRoute(parsed.data, order);
      if (checked.errors.length === 0) return checked.route;
      errors = checked.errors;
    } else {
      errors = parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
    }
    prompt = `${prompt}\n\n# Your previous output failed its checks\n${errors.map((e) => `- ${e}`).join("\n")}\nReturn corrected groups.`;
  }
  throw new PlanningFailed(`the order router's output failed its checks twice: ${errors.slice(0, 5).join("; ")}`);
}

/** The lanes the route uses, in the order they first appear. */
export const routedLanes = (route: RouteOutput): LaneId[] => [...new Set(route.groups.map((g) => g.lane))];
