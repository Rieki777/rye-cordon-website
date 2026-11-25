// WP 0.5: which job kinds each role claims, and how ROLE is read.
import { expect, test } from "vitest";
import { loadConfig } from "../../shared/config.ts";
import { JOB_KINDS, ROLES, ROLE_OF_KIND, hasRole, kindsOf, parseRole } from "../../shared/jobs.ts";

const ENV = {
  DATABASE_URL: "mysql://root@localhost/du",
  R2_ACCOUNT_ID: "acct",
  R2_ACCESS_KEY_ID: "key",
  R2_SECRET_ACCESS_KEY: "secret",
  DU_TELEGRAM_BOT_TOKEN: "123:abc",
  DU_TELEGRAM_OWNER_CHAT_ID: "987654",
  DEEPGRAM_API_KEY: "dg",
  ANTHROPIC_API_KEY: "sk",
  STORY_BRAIN_MODEL: "model-a",
  STORY_BRAIN_MODEL_LONG: "model-b",
};

test("every job kind belongs to exactly one role", () => {
  expect(Object.keys(ROLE_OF_KIND).sort()).toEqual([...JOB_KINDS].sort());
  const split = (["api", "worker", "render"] as const).flatMap((r) => kindsOf(r));
  expect([...split].sort()).toEqual([...JOB_KINDS].sort());
});

test("api captures and sweeps the drop page's uploads, render cuts, the worker runs the rest, all runs everything", () => {
  // The Resolve room: a #final file comes off Telegram on the api, as capture does.
  expect(kindsOf("api")).toEqual(["capture", "multipart_sweep", "bed_capture", "final_capture"]);
  // WP 1.3: everything that decodes or encodes media is render's; the paid voice tiers and the order parent are the worker's.
  // WP 1.5: the piece renders and the HyperFrames layer are render's too.
  // The Resolve room: the bundle moves media, and a final is probed and QC'd: render's.
  expect(kindsOf("render")).toEqual(["cut", "normalize", "analyze", "sync", "color_fit", "enhance_picture", "enhance_voice", "mezz", "render_piece", "render_variant", "graphics", "qc", "cover", "package_zip", "bed_analyze", "resolve_export", "final_check"]);
  // WP 1.6b: covers and zips read finished files and run Chrome: render's.
  expect(kindsOf("worker")).toEqual([
    "transcribe",
    "story_brain",
    "redo",
    "lessons",
    "sort",
    "provider_poll",
    "trial",
    // M1 1.2
    "order_advance",
    "piece_advance",
    "order_plan",
    "order_replan",
    // M1 1.3
    "enhance_voice_remote",
    "enhance_order",
    // M1 1.4
    "mine",
    "direct",
    "direct_revise",
    // M1 1.7
    "review_ping",
    "note_transcribe",
    // M1 1.8
    "critic",
    // M1 1.6b
    "package",
    // C1: the nightly MySQL backup
    "db_backup",
    // Upgrades v2 item 6: the Eleven Music bed fallback
    "bed_compose",
    // Upgrades v2 item 9: the weekly numbers digest
    "numbers_digest",
    // The Blender station: a Claude run and paid Modal calls
    "blender_scene",
    "blender_render",
  ]);
  expect(kindsOf("all")).toEqual([...JOB_KINDS]);
});

test("ROLE takes the five roles and nothing else", () => {
  expect(ROLES).toEqual(["all", "api", "worker", "render", "core"]);
  for (const r of ROLES) expect(parseRole(r)).toBe(r);
  expect(parseRole(undefined)).toBe("all");
  expect(parseRole("  ")).toBe("all");
  expect(parseRole(" Worker ")).toBe("worker");
  expect(() => parseRole("web")).toThrow(/ROLE: "web" is not one of all, api, worker, render, core/);
});

// 2026-11-21, Rye's render service: the main service runs as core (api and worker), and a separate
// render service takes every media kind, so heavy renders never land on the 6 GB box with the bot.
test("core is the api and the worker together: everything but render's kinds", () => {
  expect(kindsOf("core")).toEqual(JOB_KINDS.filter((k) => ROLE_OF_KIND[k] !== "render"));
  expect([...kindsOf("core"), ...kindsOf("render")].sort()).toEqual([...JOB_KINDS].sort());
  expect(hasRole("core", "api")).toBe(true);
  expect(hasRole("core", "worker")).toBe(true);
  expect(hasRole("core", "render")).toBe(false);
  for (const part of ["api", "worker", "render"] as const) expect(hasRole("all", part)).toBe(true);
  expect(hasRole("render", "api")).toBe(false);
  expect(hasRole("worker", "worker")).toBe(true);
});

test("the config reads ROLE, PORT and the Telegram send root, with today's defaults", () => {
  const c = loadConfig(ENV);
  expect(c.role).toBe("all");
  expect(c.port).toBe(3000);
  expect(c.telegram.apiRoot).toBeNull();
  expect(c.telegram.serverListen).toBe("127.0.0.1");

  const w = loadConfig({
    ...ENV,
    ROLE: "worker",
    PORT: "8080",
    DU_TELEGRAM_API_ROOT: "http://studio-api.railway.internal:8081/",
    DU_TELEGRAM_SERVER_LISTEN: "::",
  });
  expect(w.role).toBe("worker");
  expect(w.port).toBe(8080);
  // No trailing slash, so grammY's URLs come out right.
  expect(w.telegram.apiRoot).toBe("http://studio-api.railway.internal:8081");
  expect(w.telegram.serverListen).toBe("::");
  expect(() => loadConfig({ ...ENV, ROLE: "web" })).toThrow(/ROLE/);
});
