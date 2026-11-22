// The drop page's API (M1 1.1). Every route needs Rye's session; the ones that
// change something need the CSRF header too (app/web/auth.ts). The browser
// only PUTs parts to R2; everything else happens here, through shared/orders.ts.
//
// Uppy 6 (@uppy/aws-s3) has one signRequest hook and makes every S3 call
// itself, so the page points its ListParts, Complete and Abort calls at
// /api/files/:id/s3/*, which answer in S3's XML and run the same functions as
// the JSON routes. Only UploadPart goes to R2, on a presigned URL.
import { isNotNull } from "drizzle-orm";
import type { IncomingMessage, ServerResponse } from "node:http";
import { orders } from "../../shared/db/schema.ts";
import type { Config } from "../../shared/config.ts";
import { LANES, type Lane, type LaneId } from "../../shared/lanes.ts";
import {
  OrderError,
  abortFile,
  cancelDraft,
  completeFile,
  createDraft,
  finishedParts,
  getOrder,
  lastLane,
  latestDraft,
  orderView,
  registerFile,
  requestSend,
  setBriefText,
  signParts,
  updateDraft,
  type Completed,
  type NewFile,
  type OrderDeps,
  type OrderToggles,
  type SendResult,
} from "../../shared/orders.ts";
import { HttpError, readBody, readJson, sendJson, type Route, type RouteCtx } from "../http.ts";
import { guarded, type AuthDeps, type Session } from "./auth.ts";

export type DropDeps = OrderDeps & { auth: AuthDeps; config: Pick<Config, "defaultLane" | "r2"> };

/** True once any order has been sent (a draft doesn't count). */
async function anySent(db: OrderDeps["db"]): Promise<boolean> {
  const [row] = await db.select({ id: orders.id }).from(orders).where(isNotNull(orders.submittedAt)).limit(1);
  return !!row;
}

/** The drop page's lane chips in Rye's order (2026-11-21): Regen Civics first, then Divine Union, then the rest. */
const DROP_ORDER: readonly LaneId[] = ["regen-civics", "divine-union"];
export function dropOrder<L extends Pick<Lane, "id">>(lanes: readonly L[]): L[] {
  const rank = (id: LaneId) => (DROP_ORDER.includes(id) ? DROP_ORDER.indexOf(id) : DROP_ORDER.length);
  return [...lanes].sort((a, b) => rank(a.id) - rank(b.id));
}

/** A lane's toggles before Rye touches them: its default formats. */
export function laneDefaults(lane: Lane): OrderToggles {
  const f = lane.defaultFormats;
  return { shorts: f.includes("short"), longform: f.includes("longform") || f.includes("episode"), rush: false };
}

type Handler = (req: IncomingMessage, res: ServerResponse, ctx: RouteCtx & { session: Session }) => Promise<void>;

/** OrderError becomes an HTTP answer with the same status and code. */
const orderErrors =
  (fn: Handler): Handler =>
  async (req, res, ctx) => {
    try {
      await fn(req, res, ctx);
    } catch (err) {
      if (err instanceof OrderError) throw new HttpError(err.status, err.code, err.message, err.detail);
      throw err;
    }
  };

const id = (ctx: RouteCtx): string => ctx.params.id ?? "";

async function sendView(deps: DropDeps, res: ServerResponse, orderId: string, extra: Record<string, unknown> = {}): Promise<void> {
  sendJson(res, 200, { ok: true, ...extra, order: await orderView(deps.db, orderId) });
}

const sent = (r: SendResult) => ({ submitted: r.submitted, waitingFor: r.waitingFor });
const completed = (c: Completed) => ({ file: { id: c.file.id, status: c.file.status, sourceId: c.file.sourceId }, submitted: c.submitted });

function partsOf(body: Record<string, unknown>): { n: number; etag: string }[] {
  const parts = body.parts;
  if (!Array.isArray(parts)) throw new HttpError(400, "bad_parts", "parts must be a list of { n, etag }");
  return parts.map((p) => {
    const part = (p ?? {}) as Record<string, unknown>;
    if (!Number.isInteger(part.n) || typeof part.etag !== "string") throw new HttpError(400, "bad_parts", "each part needs n and etag");
    return { n: part.n as number, etag: part.etag };
  });
}

// S3's XML, as Uppy's S3 client reads it.
const xmlEscape = (s: string): string => s.replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`);

function sendXml(res: ServerResponse, status: number, body: string): void {
  res.writeHead(status, { "content-type": "application/xml; charset=utf-8", "cache-control": "no-store" });
  res.end(`<?xml version="1.0" encoding="UTF-8"?>\n${body}`);
}

/** An S3-shaped route: errors answer as S3's <Error> XML, so Uppy's client reports them. */
const s3Shaped =
  (fn: Handler): Handler =>
  async (req, res, ctx) => {
    try {
      await orderErrors(fn)(req, res, ctx);
    } catch (err) {
      if (!(err instanceof HttpError)) throw err;
      sendXml(res, err.status, `<Error><Code>${xmlEscape(err.code)}</Code><Message>${xmlEscape(err.message)}</Message></Error>`);
    }
  };

/** The parts in a CompleteMultipartUpload body. */
export function partsFromXml(xml: string): { n: number; etag: string }[] {
  const parts: { n: number; etag: string }[] = [];
  for (const m of xml.matchAll(/<Part>([\s\S]*?)<\/Part>/g)) {
    const n = /<PartNumber>\s*(\d+)\s*<\/PartNumber>/.exec(m[1] ?? "")?.[1];
    const etag = /<ETag>\s*([^<]*?)\s*<\/ETag>/.exec(m[1] ?? "")?.[1];
    if (n && etag !== undefined) parts.push({ n: Number(n), etag: etag.replace(/&quot;|&#34;/g, '"') });
  }
  return parts;
}

export function dropRoutes(deps: DropDeps): Route[] {
  const route = (method: Route["method"], path: string, fn: Handler): Route => guarded(deps.auth, method, path, orderErrors(fn));
  const s3 = (method: Route["method"], path: string, fn: Handler): Route => guarded(deps.auth, method, path, s3Shaped(fn));

  return [
    route("GET", "/api/session", async (_req, res, ctx) => {
      const draft = await latestDraft(deps.db);
      sendJson(res, 200, {
        ok: true,
        csrf: ctx.session.csrf,
        lanes: dropOrder(LANES).map((l) => ({ id: l.id, label: l.label, defaults: laneDefaults(l) })),
        lastLane: (await lastLane(deps.db)) ?? deps.config.defaultLane,
        // QA M10: before his first sent order, the page waits for Rye to tap a lane.
        firstOrder: !(await anySent(deps.db)),
        draft: draft ? await orderView(deps.db, draft.id) : null,
      });
    }),

    route("POST", "/api/orders", async (req, res) => {
      const body = await readJson(req);
      const order = await createDraft(deps, { lane: body.lane as LaneId, toggles: body.toggles as OrderToggles });
      await sendView(deps, res, order.id, { orderId: order.id, seq: order.seq });
    }),

    route("GET", "/api/orders/:id", async (_req, res, ctx) => {
      if (!(await getOrder(deps.db, id(ctx)))) throw new HttpError(404, "no_order", `No order ${id(ctx)}`);
      await sendView(deps, res, id(ctx));
    }),

    route("PUT", "/api/orders/:id", async (req, res, ctx) => {
      const body = await readJson(req);
      const input: { lane?: LaneId; toggles?: OrderToggles } = {};
      if (body.lane !== undefined) input.lane = body.lane as LaneId;
      if (body.toggles !== undefined) input.toggles = body.toggles as OrderToggles;
      await updateDraft(deps, id(ctx), input);
      await sendView(deps, res, id(ctx));
    }),

    route("DELETE", "/api/orders/:id", async (_req, res, ctx) => {
      await cancelDraft(deps, id(ctx));
      sendJson(res, 200, { ok: true });
    }),

    route("POST", "/api/orders/:id/files", async (req, res, ctx) => {
      const body = await readJson(req);
      const ticket = await registerFile(deps, id(ctx), body as unknown as NewFile);
      sendJson(res, 200, { ok: true, ...ticket });
    }),

    route("POST", "/api/orders/:id/brief", async (req, res, ctx) => {
      const body = await readJson(req);
      const result = await setBriefText(deps, id(ctx), body.text as string);
      await sendView(deps, res, id(ctx), sent(result));
    }),

    route("POST", "/api/orders/:id/submit", async (_req, res, ctx) => {
      const result = await requestSend(deps, id(ctx));
      await sendView(deps, res, id(ctx), sent(result));
    }),

    route("POST", "/api/files/:id/parts", async (req, res, ctx) => {
      const body = await readJson(req);
      if (!Array.isArray(body.parts)) throw new HttpError(400, "bad_parts", "parts must be a list of part numbers");
      sendJson(res, 200, { ok: true, urls: await signParts(deps, id(ctx), body.parts as number[]) });
    }),

    route("GET", "/api/files/:id/parts", async (_req, res, ctx) => {
      sendJson(res, 200, { ok: true, parts: await finishedParts(deps, id(ctx)) });
    }),

    route("POST", "/api/files/:id/complete", async (req, res, ctx) => {
      const done = await completeFile(deps, id(ctx), partsOf(await readJson(req)));
      await sendView(deps, res, done.order.id, completed(done));
    }),

    route("POST", "/api/files/:id/abort", async (_req, res, ctx) => {
      const done = await abortFile(deps, id(ctx));
      await sendView(deps, res, done.order.id, completed(done));
    }),

    // Uppy's S3 calls, in S3's own shapes.
    s3("GET", "/api/files/:id/s3/parts", async (_req, res, ctx) => {
      const parts = await finishedParts(deps, id(ctx));
      const items = parts.map((p) => `<Part><PartNumber>${p.n}</PartNumber><ETag>"${xmlEscape(p.etag)}"</ETag><Size>${p.size}</Size></Part>`);
      sendXml(res, 200, `<ListPartsResult><UploadId>${xmlEscape(id(ctx))}</UploadId>${items.join("")}</ListPartsResult>`);
    }),

    s3("POST", "/api/files/:id/s3/complete", async (req, res, ctx) => {
      const done = await completeFile(deps, id(ctx), partsFromXml(await readBody(req)));
      const key = xmlEscape(done.file.r2Key);
      sendXml(
        res,
        200,
        `<CompleteMultipartUploadResult><Location>${key}</Location><Bucket>${xmlEscape(deps.config.r2.bucket)}</Bucket><Key>${key}</Key><ETag>"${xmlEscape(done.file.id)}"</ETag></CompleteMultipartUploadResult>`,
      );
    }),

    s3("DELETE", "/api/files/:id/s3/abort", async (_req, res, ctx) => {
      await abortFile(deps, id(ctx));
      res.writeHead(204, { "cache-control": "no-store" });
      res.end();
    }),
  ];
}
