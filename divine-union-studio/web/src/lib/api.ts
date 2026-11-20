// The Studio's API from the browser. Same origin, the session cookie rides
// along; every change carries the CSRF value (double submit, app/web/auth.ts).
// Shared by the drop page and, later, the review room.

export const CSRF_HEADER = "x-studio-csrf";

/** The API refused: its status, its code, and anything it said. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly detail: Record<string, unknown>;

  constructor(status: number, code: string, message: string, detail: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
}

let csrf = "";

/** The CSRF value: from /api/session, or the studio_csrf cookie before that answers. */
export function setCsrf(value: string): void {
  csrf = value;
}

export function csrfValue(): string {
  if (csrf) return csrf;
  const m = /(?:^|;\s*)(?:__Host-)?studio_csrf=([^;]+)/.exec(document.cookie);
  return m ? decodeURIComponent(m[1]!) : "";
}

/** The CSRF header, for requests made by others (Uppy's S3 client). */
export const csrfHeaders = (): Record<string, string> => ({ [CSRF_HEADER]: csrfValue() });

export async function api<T>(path: string, opts: { method?: "GET" | "POST" | "PUT" | "DELETE"; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const method = opts.method ?? "GET";
  const res = await fetch(path, {
    method,
    credentials: "same-origin",
    headers: { "content-type": "application/json", ...(method === "GET" ? {} : csrfHeaders()) },
    ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
    ...(opts.signal ? { signal: opts.signal } : {}),
  });
  const text = await res.text();
  let body: Record<string, unknown> = {};
  try {
    body = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    body = { error: text.slice(0, 200) };
  }
  if (!res.ok) {
    const { error, code, ok: _ok, ...detail } = body;
    throw new ApiError(res.status, String(code ?? res.status), String(error ?? res.statusText), detail);
  }
  return body as T;
}

// The shapes the drop API answers with (app/web/drop.ts, shared/orders.ts).
export type Toggles = { shorts: boolean; longform: boolean; rush: boolean };
export type LaneInfo = { id: string; label: string; defaults: Toggles };
export type FileView = { id: string; n: number; role: "source" | "brief"; name: string; bytes: number; status: "uploading" | "complete" | "aborted" | "reused" | "refused"; fingerprint: string; refusedReason?: string };
export type OrderView = {
  id: string;
  seq: number;
  lane: string;
  status: string;
  toggles: Toggles;
  briefText: string | null;
  voiceBrief: boolean;
  sendRequested: boolean;
  files: FileView[];
};
export type SessionView = { csrf: string; lanes: LaneInfo[]; lastLane: string; draft: OrderView | null; firstOrder?: boolean };
export type Part = { n: number; etag: string; size: number };
export type Ticket =
  | { fileId: string; role: "source"; status: "uploading"; key: string; uploadId: string; partSize: number; parts: Part[] }
  | { fileId: string; role: "brief"; status: "uploading"; key: string; putUrl: string }
  | { fileId: string; role: "source" | "brief"; status: "complete" | "reused"; key: string; sourceId: string | null };
export type Waiting = { files: number; brief: boolean };
export type SendAnswer = { order: OrderView; submitted: boolean; waitingFor: Waiting };
