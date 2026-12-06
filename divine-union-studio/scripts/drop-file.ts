// pnpm drop:file <link> <lane> "<brief>" <file> [file...]: a drop from the
// laptop, through the drop page's own API, for files too big or too awkward
// for a phone (or for a test run). The link is a one-time /drop link from
// /drop in Telegram, or the word railway: studio-api makes one through the
// Railway CLI and it's used at once. It signs in once, makes a draft order in the lane, uploads
// each file in parts straight to R2 on presigned URLs (as the page's Uppy
// does), adds the brief and sends the order. The Studio then plans it, and
// the plan card comes to Telegram as for any drop.
//
// Options: --dry-run stops before the order is sent (the draft stays; the
// page shows it). Lanes: du (Divine Union), civics (Regen Civics).
import { createHash } from "node:crypto";
import { open, stat } from "node:fs/promises";
import path from "node:path";

type Ticket =
  | { fileId: string; role: "source"; status: "uploading"; key: string; uploadId: string; partSize: number; parts: { n: number; etag: string; size: number }[] }
  | { fileId: string; role: string; status: "complete" | "reused"; key: string; sourceId: string | null };

const LANE_WORDS: Record<string, string> = { du: "divine-union", "divine-union": "divine-union", civics: "regen-civics", "regen-civics": "regen-civics" };
const SLICE = 1024 * 1024;
const MIME: Record<string, string> = { ".mov": "video/quicktime", ".mp4": "video/mp4", ".m4v": "video/x-m4v" };

function usage(msg?: string): never {
  if (msg) console.error(msg);
  console.error('Usage: pnpm drop:file <one-time /drop link | railway> <du|civics> "<brief>" <file> [file...] [--dry-run]');
  process.exit(2);
}

/** The page's fingerprint (web/src/lib/fingerprint.ts): SHA-256 of the first and last MiB, size and lastModified. */
export async function fingerprint(file: string, size: number, lastModified: number): Promise<string> {
  const fh = await open(file, "r");
  try {
    const head = Buffer.alloc(Math.min(SLICE, size));
    await fh.read(head, 0, head.length, 0);
    const tailStart = Math.max(0, size - SLICE);
    const tail = Buffer.alloc(size - tailStart);
    await fh.read(tail, 0, tail.length, tailStart);
    return createHash("sha256").update(head).update(tail).update(`:${size}:${lastModified}`).digest("hex");
  } finally {
    await fh.close();
  }
}

/**
 * "railway" in place of the link: studio-api makes one, as /drop does
 * (`railway ssh` runs scripts/studio-link.ts there, so the session secret
 * never leaves Railway). Needs the Railway CLI, signed in and linked to the
 * Studio's project. The link is used at once and never printed.
 */
async function linkFromRailway(): Promise<string> {
  const { execSync } = await import("node:child_process");
  // One fixed command line (nothing from the user in it), so a shell finds railway.cmd on Windows too.
  const out = execSync("railway ssh -- node scripts/studio-link.ts /drop", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const link = /https:\/\/\S+\/enter\?t=\S+/.exec(out)?.[0];
  if (!link) usage("Railway didn't give a link. Check `railway status` shows the Divine-Union-Studio project, or use /drop's link.");
  return link;
}

/** Signs in with the one-time link: the 303 sets the session and CSRF cookies. */
async function signIn(link: string): Promise<{ base: string; cookie: string; csrf: string }> {
  const url = new URL(link);
  const res = await fetch(url, { redirect: "manual" });
  const set = res.headers.getSetCookie();
  if (res.status !== 303 || set.length === 0) usage(`The link didn't sign in (HTTP ${res.status}). It works once, for 10 minutes: get a fresh one.`);
  const pairs = set.map((c) => c.split(";")[0]!);
  const csrf = pairs.find((p) => /studio_csrf=/.test(p))?.split("=")[1] ?? "";
  return { base: url.origin, cookie: pairs.join("; "), csrf };
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const [link, laneWord, brief, ...files] = args.filter((a) => a !== "--dry-run");
  if (!link || !laneWord || brief === undefined || files.length === 0) usage();
  const lane = LANE_WORDS[laneWord.toLowerCase()];
  if (!lane) usage(`No lane ${laneWord}. Lanes: du, civics.`);

  const s = await signIn(link === "railway" ? await linkFromRailway() : link);
  const api = async <T>(p: string, init: { method?: string; body?: unknown } = {}): Promise<T> => {
    const method = init.method ?? "GET";
    const res = await fetch(`${s.base}${p}`, {
      method,
      headers: { cookie: s.cookie, ...(method === "GET" ? {} : { "x-studio-csrf": s.csrf, "content-type": "application/json" }) },
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`${method} ${p}: HTTP ${res.status} ${text.slice(0, 300)}`);
    return JSON.parse(text) as T;
  };

  const session = await api<{ lanes: { id: string; defaults: unknown }[]; draft: { id: string; seq: number } | null }>("/api/session");
  const defaults = session.lanes.find((l) => l.id === lane)?.defaults;
  if (!defaults) usage(`The Studio has no lane ${lane}.`);
  const made = await api<{ orderId: string; seq: number }>("/api/orders", { method: "POST", body: { lane, toggles: defaults } });
  console.log(`Draft order ${made.seq} in ${lane}.`);

  for (const file of files) {
    const st = await stat(file);
    const name = path.basename(file);
    const lastModified = Math.floor(st.mtimeMs);
    const type = MIME[path.extname(name).toLowerCase()] ?? "video/quicktime";
    const ticket = await api<Ticket>(`/api/orders/${made.orderId}/files`, {
      method: "POST",
      body: { name, size: st.size, type, lastModified, fingerprint: await fingerprint(file, st.size, lastModified) },
    });
    if (ticket.status !== "uploading" || ticket.role !== "source") {
      console.log(`${name}: ${ticket.status} (the Studio already has it).`);
      continue;
    }
    const done = new Map(ticket.parts.map((p) => [p.n, p]));
    const count = Math.ceil(st.size / ticket.partSize);
    const fh = await open(file, "r");
    const parts: { n: number; etag: string }[] = [];
    const t0 = Date.now();
    try {
      for (let n = 1; n <= count; n++) {
        const have = done.get(n);
        if (have) {
          parts.push({ n, etag: have.etag });
          continue;
        }
        const start = (n - 1) * ticket.partSize;
        const body = Buffer.alloc(Math.min(ticket.partSize, st.size - start));
        await fh.read(body, 0, body.length, start);
        const { urls } = await api<{ urls: { n: number; url: string }[] }>(`/api/files/${ticket.fileId}/parts`, { method: "POST", body: { parts: [n] } });
        const url = urls[0]?.url;
        if (!url) throw new Error(`No URL for part ${n}`);
        let etag = "";
        for (let attempt = 1; attempt <= 4 && !etag; attempt++) {
          const res = await fetch(url, { method: "PUT", body }).catch((err: unknown) => err as Error);
          if (res instanceof Response && res.ok) etag = res.headers.get("etag") ?? "";
          else if (attempt === 4) throw new Error(`Part ${n} failed: ${res instanceof Response ? `HTTP ${res.status}` : res.message}`);
        }
        parts.push({ n, etag });
        const mb = (start + body.length) / 1e6;
        process.stdout.write(`\r${name}: part ${n}/${count}, ${mb.toFixed(0)} MB, ${(mb / ((Date.now() - t0) / 1000)).toFixed(1)} MB/s   `);
      }
    } finally {
      await fh.close();
    }
    const fin = await api<{ file: { status: string } }>(`/api/files/${ticket.fileId}/complete`, { method: "POST", body: { parts } });
    console.log(`\n${name}: ${fin.file.status}.`);
  }

  if (brief.trim()) await api(`/api/orders/${made.orderId}/brief`, { method: "POST", body: { text: brief } });
  if (dryRun) return void console.log(`Dry run: order ${made.seq} stays a draft. Open the drop page to send or cancel it.`);
  const sent = await api<{ submitted: boolean; waitingFor: unknown }>(`/api/orders/${made.orderId}/submit`, { method: "POST" });
  console.log(sent.submitted ? `Sent order ${made.seq}. The plan card comes to Telegram.` : `Order ${made.seq} is waiting for: ${JSON.stringify(sent.waitingFor)}`);
}

// Run as a script (not when a test imports fingerprint).
if (process.argv[1]?.endsWith("drop-file.ts")) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
