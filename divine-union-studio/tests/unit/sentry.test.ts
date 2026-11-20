// WP 0.5: Sentry only with a DSN, tagged with role and release, with secrets
// and request data scrubbed, and each dead job reported once.
import * as Sentry from "@sentry/node";
import { afterAll, afterEach, expect, test } from "vitest";
import { FREE_RECLAIMS, claim, enqueue, reclaimExpired, type Job } from "../../shared/jobs.ts";
import { initSentry, report, scrubEvent, scrubText, secretsIn, setReporter, type Reporter } from "../../shared/sentry.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { seedUpload } from "../helpers/seed.ts";

const TOKEN = "7712345678:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw";
const ENV = {
  DU_TELEGRAM_BOT_TOKEN: TOKEN,
  ANTHROPIC_API_KEY: "sk-ant-api03-abcdefghijklmnop",
  R2_SECRET_ACCESS_KEY: "r2secretvalue123",
  DATABASE_URL: "mysql://root:hunter2pass@mysql.railway.internal:3306/railway",
  DU_TELEGRAM_API_HASH: "0123456789abcdef",
  TZ: "America/Los_Angeles",
  ROLE: "worker",
};

afterAll(async () => {
  await Sentry.close(1000);
});

test("without SENTRY_DSN nothing is initialized", () => {
  expect(initSentry({ ...ENV }, "worker")).toBe(false);
  expect(initSentry({ ...ENV, SENTRY_DSN: "  " }, "worker")).toBe(false);
  expect(Sentry.isInitialized()).toBe(false);
  expect(Sentry.getClient()).toBeUndefined();
});

test("the secret values come from env names that look secret, not every variable", () => {
  const secrets = secretsIn(ENV);
  expect(secrets).toEqual(
    expect.arrayContaining([TOKEN, "sk-ant-api03-abcdefghijklmnop", "r2secretvalue123", ENV.DATABASE_URL, "0123456789abcdef"]),
  );
  expect(secrets).not.toContain("America/Los_Angeles");
  expect(secrets).not.toContain("worker");
});

test("scrubbing removes tokens, keys and passwords from any text", () => {
  const secrets = secretsIn(ENV);
  const text = [
    `POST https://api.telegram.org/bot${TOKEN}/sendMessage failed`,
    "the bot 999:AAAAbbbbCCCCddddEEEEffffGGGG_hhhh-iiii from somewhere else",
    "x-api-key sk-ant-api03-zzzzzzzzzzzzzzzzzzzz and Authorization: Bearer abc.def.ghi",
    "connect mysql://admin:s3cret@10.0.0.1/db",
    "r2 said r2secretvalue123",
    "https://x.test/cb?token=abcd1234&lane=regen-civics",
  ].join("\n");
  const out = scrubText(text, secrets);
  for (const leak of [TOKEN, "999:AAAA", "sk-ant-api03-zzz", "abc.def.ghi", "s3cret", "r2secretvalue123", "abcd1234"]) {
    expect(out).not.toContain(leak);
  }
  expect(out).toContain("lane=regen-civics");
  expect(out).toContain("sendMessage failed");
});

test("events lose request headers, cookies and bodies, and every string is scrubbed", () => {
  const secrets = secretsIn(ENV);
  const event = scrubEvent(
    {
      message: `boom with ${TOKEN}`,
      request: { url: `http://x/bot${TOKEN}/getMe`, headers: { authorization: "Bearer zzz" }, cookies: { a: "b" }, data: "prompt text" },
      exception: { values: [{ type: "Error", value: `fetch https://api.telegram.org/bot${TOKEN}/sendVideo` }] },
      breadcrumbs: [{ message: "r2secretvalue123 logged", data: { url: `https://api.telegram.org/bot${TOKEN}/x` } }],
      extra: { lastError: "Access denied for user root:hunter2pass" },
    },
    secrets,
  );
  const json = JSON.stringify(event);
  expect(json).not.toContain(TOKEN);
  expect(json).not.toContain("r2secretvalue123");
  expect(json).not.toContain("hunter2pass");
  expect(json).not.toContain("prompt text");
  expect(event.request?.headers).toBeUndefined();
  expect(event.request?.cookies).toBeUndefined();
  expect(event.request?.data).toBeUndefined();
});

test("with a DSN it is initialized, tagged with role and release, and what it sends is scrubbed", async () => {
  const bodies: string[] = [];
  const ok = initSentry(
    { ...ENV, SENTRY_DSN: "https://public@o0.ingest.sentry.io/0", RAILWAY_GIT_COMMIT_SHA: "abc123def456", RAILWAY_ENVIRONMENT_NAME: "production" },
    "worker",
    {
      transport: (options) =>
        Sentry.createTransport(options, async (req) => {
          bodies.push(typeof req.body === "string" ? req.body : new TextDecoder().decode(req.body));
          return { statusCode: 200 };
        }),
    },
  );
  expect(ok).toBe(true);
  expect(Sentry.isInitialized()).toBe(true);
  const options = Sentry.getClient()?.getOptions();
  expect(options?.release).toBe("abc123def456");
  expect(options?.environment).toBe("production");
  // Nothing about requests, local variables or AI calls (prompts) is collected.
  expect(options?.dataCollection).toMatchObject({
    httpHeaders: false,
    httpBodies: [],
    cookies: false,
    stackFrameVariables: false,
    frameContextLines: 0,
    genAI: { inputs: false, outputs: false },
  });
  expect(options?.tracesSampleRate).toBeUndefined();

  Sentry.captureException(new Error(`Telegram call https://api.telegram.org/bot${TOKEN}/sendMessage failed`));
  await Sentry.flush(2000);
  const sent = bodies.join("\n");
  expect(sent).toContain('"role":"worker"');
  expect(sent).toContain("sendMessage failed");
  expect(sent).not.toContain(TOKEN);

  // A dead job through the installed reporter: its error is cut short, its response body dropped.
  bodies.length = 0;
  report.deadJob({
    id: "01JOB",
    kind: "transcribe",
    subject: "01SRC",
    laneId: null,
    attempts: 5,
    lastError: `Deepgram 400: {"err_msg":"${SPOKEN}"} ${"x".repeat(400)}`,
  } as Job);
  report.error(new Error(`Deepgram 400: {"err_msg":"${SPOKEN}"} ${"y".repeat(400)}`), { kind: "transcribe" });
  await Sentry.flush(2000);
  const dead = bodies.join("\n");
  expect(dead).toContain("Dead job: transcribe");
  expect(dead).toContain("Deepgram 400");
  expect(dead).not.toContain("aura tax");
  expect(dead).not.toMatch(/x{201}/);
  expect(dead).not.toMatch(/y{201}/);
});

const SPOKEN = "the aura tax is due by the full moon, she said into the mic";

test("messages, exception values and extras are cut to 200 characters, with quoted bodies stripped", () => {
  const long = "z".repeat(500);
  const event = scrubEvent(
    {
      message: `Telegram 400: Bad Request: "${SPOKEN}" ${long}`,
      exception: {
        values: [
          { type: "Error", value: `Deepgram 400: {"err_code":"BAD","err_msg":"${SPOKEN}"}` },
          { type: "Error", value: `ffmpeg said <html><body>${SPOKEN}</body></html> then exited` },
          { type: "Error", value: long },
        ],
      },
      extra: { lastError: `upload failed: '${SPOKEN}' ${long}`, attempts: 3 },
    },
    [],
  );
  const json = JSON.stringify(event);
  expect(json).not.toContain("aura tax");
  expect(event.message?.length).toBeLessThanOrEqual(203);
  expect(event.message).toMatch(/^Telegram 400: Bad Request: /);
  expect(event.exception?.values?.[0]?.value).toBe("Deepgram 400: {...}");
  expect(event.exception?.values?.[1]?.value).toBe("ffmpeg said <...> then exited");
  expect(event.exception?.values?.[2]?.value?.length).toBeLessThanOrEqual(203);
  expect(String(event.extra?.lastError).length).toBeLessThanOrEqual(203);
  expect(event.extra?.attempts).toBe(3);
});

let t: TestApp | null = null;
afterEach(async () => {
  await t?.cleanup();
  t = null;
});

test("a dead job is reported once, with ids and the error only", async () => {
  const reports: { kind: string; subject: string; attempts: number; lastError: string | null }[] = [];
  const errors: unknown[] = [];
  const recording: Reporter = {
    error: (err) => void errors.push(err),
    deadJob: (job) => void reports.push({ kind: job.kind, subject: job.subject, attempts: job.attempts, lastError: job.lastError }),
  };
  const previous = setReporter(recording);
  try {
    t = await makeTestApp();
    const id = await seedUpload(t.db, { status: "received" });
    await enqueue(t.db, { kind: "transcribe", subject: id, idempotencyKey: `transcribe:${id}:0`, maxAttempts: 1 });
    // H7: the crash after the free reclaims is the one that counts.
    for (let i = 0; i <= FREE_RECLAIMS; i++) {
      await claim(t.db, { kinds: ["transcribe"], leaseMs: 60_000 });
      await reclaimExpired(t.db, new Date(Date.now() + 3_600_000));
    }
    t.messenger.failNext(/stopped working/);
    await t.app.tick();
    await t.app.tick();
    await t.app.tick();
    expect(reports).toEqual([
      { kind: "transcribe", subject: id, attempts: 1, lastError: "lease expired: the worker stopped heartbeating" },
    ]);
    expect(t.messenger.texts().filter((m) => m.includes("stopped working"))).toHaveLength(1);
  } finally {
    setReporter(previous);
  }
});
