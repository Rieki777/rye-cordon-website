// pnpm studio:link [next]: prints a one-time link to the drop page (or
// /review, /order), as /drop in Telegram sends, so the page can be tried
// locally without the bot. Reads DATABASE_URL, STUDIO_SESSION_SECRET and
// STUDIO_PUBLIC_URL (default http://localhost:PORT) from .env. Works once,
// for 10 minutes. The app must have booted once on this database (migrations).
import { createLoginLink } from "../app/web/auth.ts";
import { makeDb } from "../shared/db/client.ts";

const url = process.env.DATABASE_URL;
const secret = process.env.STUDIO_SESSION_SECRET?.trim();
if (!url || !secret) {
  console.error("Set DATABASE_URL and STUDIO_SESSION_SECRET (at least 32 characters) in .env.");
  process.exit(2);
}
if (secret.length < 32) {
  console.error("STUDIO_SESSION_SECRET must be at least 32 characters.");
  process.exit(2);
}
const publicUrl = (process.env.STUDIO_PUBLIC_URL?.trim() || `http://localhost:${process.env.PORT?.trim() || "3000"}`).replace(/\/+$/, "");
const next = process.argv[2] ?? "/drop";
const { db, pool } = makeDb(url);
try {
  console.log(await createLoginLink({ db, secret, publicUrl }, next));
} finally {
  await pool.end();
}
