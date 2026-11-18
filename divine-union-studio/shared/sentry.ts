// Error reporting. Sentry runs only when SENTRY_DSN is set; without it every
// report is a no-op and nothing is initialized. Telegram stays the place Rye
// hears about failures; Sentry is the record behind it.
//
// What goes out: error text, stack traces, job kind and ids, role, release.
// What never goes out: prompts, transcripts, captions, media, request
// headers, cookies or bodies. Every string is scrubbed of secrets first.
import * as Sentry from "@sentry/node";
import type { Job, Role } from "./jobs.ts";
import { versionOf } from "./version.ts";

export type ReportContext = Record<string, string | number | null | undefined>;

/** Where errors are reported. The default does nothing; initSentry installs Sentry's. */
export type Reporter = {
  /** An error the app caught and survived: a worker loop, a Telegram handler. */
  error(err: unknown, context?: ReportContext): void;
  /** A job out of attempts. Called once per dead job. */
  deadJob(job: Job): void;
};

const NOOP: Reporter = { error: () => {}, deadJob: () => {} };
let current: Reporter = NOOP;

/** Reports to whichever reporter is installed. Safe to call before or without Sentry. */
export const report: Reporter = {
  error: (err, context) => current.error(err, context),
  deadJob: (job) => current.deadJob(job),
};

/** Installs a reporter and returns the one it replaced (tests record with it). */
export function setReporter(reporter: Reporter): Reporter {
  const previous = current;
  current = reporter;
  return previous;
}

const FILTERED = "[Filtered]";
/** Env names whose values are secrets. */
const SECRET_NAME = /TOKEN|KEY|SECRET|HASH|PASSWORD|PASSWD|DSN|DATABASE_URL|CREDENTIAL|JSON/i;
/** Shorter values are too likely to appear by chance to replace. */
const MIN_SECRET = 6;

/** The secret values in this environment, longest first: every secret-looking variable, and any password in a URL. */
export function secretsIn(env: NodeJS.ProcessEnv): string[] {
  const out = new Set<string>();
  for (const [name, raw] of Object.entries(env)) {
    const value = raw?.trim();
    if (!value) continue;
    if (SECRET_NAME.test(name) && value.length >= MIN_SECRET) out.add(value);
    try {
      const url = new URL(value);
      if (url.password) out.add(decodeURIComponent(url.password));
    } catch {
      // Not a URL.
    }
  }
  return [...out].filter((s) => s.length >= MIN_SECRET).sort((a, b) => b.length - a.length);
}

const PATTERNS: [RegExp, string][] = [
  // Telegram bot tokens, alone or inside /bot<token>/ URLs.
  [/(?<!\d)\d{3,}:[A-Za-z0-9_-]{30,}/g, "[bot token]"],
  // Anthropic keys.
  [/sk-ant-[A-Za-z0-9_-]+/g, FILTERED],
  // Authorization header values.
  [/\b(Bearer|Basic|Token)\s+[A-Za-z0-9._~+/=-]{6,}/gi, `$1 ${FILTERED}`],
  // Passwords in connection strings: scheme://user:password@host.
  [/(\/\/[^\s:/@]+):[^\s@/]+@/g, `$1:${FILTERED}@`],
  // Secrets in query strings, presigned URLs included.
  [/([?&](?:token|key|api_key|apikey|access_token|secret|password|signature|sig|x-amz-signature|x-amz-credential|x-amz-security-token)=)[^&\s#"]+/gi, `$1${FILTERED}`],
];

export function scrubText(text: string, secrets: readonly string[]): string {
  let out = text;
  for (const secret of secrets) out = out.split(secret).join(FILTERED);
  for (const [pattern, replacement] of PATTERNS) out = out.replace(pattern, replacement);
  return out;
}

function scrubDeep<T>(value: T, secrets: readonly string[], depth = 0): T {
  if (typeof value === "string") return scrubText(value, secrets) as T;
  if (depth > 12 || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((v) => scrubDeep(v, secrets, depth + 1)) as T;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) out[k] = scrubDeep(v, secrets, depth + 1);
  return out as T;
}

/** An event with request headers, cookies and bodies dropped, and every string scrubbed. */
export function scrubEvent<E extends Sentry.Event>(event: E, secrets: readonly string[]): E {
  if (event.request) {
    const { headers: _h, cookies: _c, data: _d, ...rest } = event.request;
    event.request = rest;
  }
  return scrubDeep(event, secrets);
}

/** Console lines stay out (they can carry message text); the rest is scrubbed and kept short. */
function scrubBreadcrumb(crumb: Sentry.Breadcrumb, secrets: readonly string[]): Sentry.Breadcrumb | null {
  if (crumb.category === "console") return null;
  const out = scrubDeep(crumb, secrets);
  if (out.message && out.message.length > 300) out.message = `${out.message.slice(0, 300)}...`;
  return out;
}

const sentryReporter: Reporter = {
  error: (err, context = {}) => {
    Sentry.captureException(err, { tags: Object.fromEntries(Object.entries(context).filter(([, v]) => v != null)) });
  },
  deadJob: (job) => {
    // Ids and the error only: never the payload, which can carry Rye's notes.
    Sentry.captureMessage(`Dead job: ${job.kind}`, {
      level: "error",
      fingerprint: ["dead-job", job.kind],
      tags: { kind: job.kind, lane: job.laneId ?? "none" },
      extra: { jobId: job.id, subject: job.subject, attempts: job.attempts, lastError: (job.lastError ?? "").slice(0, 500) },
    });
  },
};

/** Every category of collected data off. Error text and stack traces still go, scrubbed. */
export const NO_DATA_COLLECTION = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [],
  urlQueryParams: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
} satisfies NonNullable<Sentry.NodeOptions["dataCollection"]>;

export type SentryOptions = { transport?: Sentry.NodeOptions["transport"] };

/**
 * Starts Sentry if SENTRY_DSN is set, tagged with the role and the release
 * (the git sha on Railway). Returns false, and does nothing, without a DSN.
 */
export function initSentry(env: NodeJS.ProcessEnv, role: Role, opts: SentryOptions = {}): boolean {
  const dsn = env.SENTRY_DSN?.trim();
  if (!dsn) return false;
  const secrets = secretsIn(env);
  Sentry.init({
    dsn,
    release: versionOf(env).release,
    environment: env.RAILWAY_ENVIRONMENT_NAME?.trim() || "development",
    // Errors only: no traces (no tracesSampleRate). And collect nothing about
    // people, requests, queries or AI calls: the SDK's defaults would record
    // headers, bodies, local variables, and gen-AI inputs and outputs (prompts).
    dataCollection: NO_DATA_COLLECTION,
    maxBreadcrumbs: 30,
    initialScope: { tags: { role } },
    beforeSend: (event) => scrubEvent(event, secrets),
    beforeBreadcrumb: (crumb) => scrubBreadcrumb(crumb, secrets),
    ...(opts.transport ? { transport: opts.transport } : {}),
  });
  setReporter(sentryReporter);
  return true;
}

/** Sends what's queued before the process exits. A no-op without Sentry. */
export async function flushSentry(timeoutMs = 2000): Promise<void> {
  if (Sentry.isInitialized()) await Sentry.flush(timeoutMs).catch(() => false);
}
