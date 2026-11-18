# WP 1.1: the drop page

*2026-11-17. Board row 1.1. Builder A. Source: `docs/plans/m1-drop-and-uplevel.md`
sections 0 to 2, package 1.1, sections 4 to 9; `docs/research/2026-11-17/infrastructure.md`
sections 1 and 2; `app/http.ts` and `app/roles.ts` (WP 0.5). This file refines
the M1 plan and changes none of its contracts.*

## Goal

On his phone Rye opens `studio.multiplayer.earth/drop` from a one-time link
the bot sends, picks 5 or 6 videos (each up to 5 GB), records a voice note or
types a brief, and taps Send. Every byte goes from Safari straight to R2. The
order becomes `submitted` when the last file is safe, and Telegram says so in
one message. The files are transcribed as today; the story brain and the cut
leave them alone (1.2 takes orders from there).

```
 Telegram /drop --> one-time link (10 min, single use) --> /enter --> studio_session cookie (60 days) --> /drop
 /drop: lane chips, Add videos, brief (voice or text), toggles, Send
   pick file --> fingerprint (SHA-256 of first and last MiB + size + lastModified)
             --> POST /api/orders/:id/files --> new: CreateMultipartUpload | resume: ListParts | reuse: linked
             --> Uppy (@uppy/aws-s3, signRequest) --> PUT 64 MiB parts to R2 presigned URLs (15 min each)
             --> complete: server ListParts check, CompleteMultipartUpload, HEAD size check
             --> one transaction: uploads row (origin web, order_id, received) + order_files complete
   Send --> send_requested_at --> submitted once every source is complete and a brief exists --> Telegram ack
```

## 0. Day 1: schema-only merge

Commit 1 of this branch is `drizzle/0011_orders.sql`, the schema in
`shared/db/schema.ts` (block `// M1 1.1: drop`), `ORDER_STATUSES` and every
order transition in `shared/status.ts`, and the types of `shared/orders.ts`,
with the migration test. It can merge alone so 1.2 and 1.3 build on real tables.

**Numbering.** 0.8's `0010_trials` is not on the base yet. The migration is
generated now as `0011_orders` with journal index 10. At rebase onto 0.8 the
coordinator (or this builder) deletes it and runs `pnpm db:generate --name
orders` after `0010_trials`, as 0.4 and 0.7 did; the SQL is the same.

## 1. Spike S3, for Rye (day 1, does not block the build)

What it proves: iPhone Safari can PUT 64 MiB parts to R2 presigned UploadPart
URLs, read the `ETag` header through CORS, survive a screen lock by resuming,
and never store an empty or short part.

**Before (Rye, once):** section 8 steps 3 and 5 below, and deploy this branch
to studio-api (any domain works: the Railway one is fine before DNS).

**Steps (Rye, on the iPhone, about 20 minutes on good Wi-Fi):**
1. In Telegram, send `/drop` to the bot. Tap the link within 10 minutes.
2. The drop page opens. Tap "Add videos" and pick three clips of about 1 GB
   each (Photos, Recents). Uploads start at once.
3. When the first ring passes about 30%, lock the phone. Wait 1 minute.
4. Unlock. The page says "Paused while the screen was locked" and carries on
   by itself; if it doesn't, tap "Resume". Rings must not start again from 0.
5. Close the Safari tab mid-upload. Send `/drop` again, open the new link,
   tap "Add videos" and pick the same three clips. Each one must say
   "Picking up where it left off" and finish from where it stopped.
6. Type "spike S3, ignore" in the brief box and tap Send.
7. The bot says "Order N: 3 videos, ... Planning now." within a minute of the
   last ring closing.

**Pass:** step 7 arrives; `/costs` shows only the Deepgram line for three
clips; no ring restarted from 0 in steps 4 and 5. **The coordinator checks**
on R2 that each `raw/.../*.mov` is the exact size of the clip on the phone,
and in the api log that no complete was refused ("size mismatch" or "short
part"). **If it fails:** the M1 plan's fallback, 16 MiB parts and stricter
resume (one constant, `PART_SIZE` in `shared/orders.ts`), or signing parts
with full SigV4 headers through Uppy's `signRequest`. Result goes here:

> *S3 result: not run yet.*

## 2. What the server does

`app/http.ts` (0.5) grows, without changing `/health`:
- path params (`/api/orders/:id`), prefix routes (`/assets/*`), the `query`
  on every route; HEAD answers like GET with no body;
- static files from `web/dist`, `index.html` for `/drop`, `/review`, `/order`
  and anything under them (the SPA fallback), hashed `/assets/*` cached a year;
  a missing build answers 503 "the web app isn't built";
- JSON bodies capped at 1 MB (413), bad JSON 400, `HttpError` for the rest;
- security headers on every answer: CSP (`default-src 'self'`; media, connect
  and img add only the R2 S3 API host; `frame-ancestors 'none'`), `nosniff`,
  `Referrer-Policy: no-referrer` (the login token never leaks in a Referer),
  `Permissions-Policy: microphone=(self)`, HSTS when the public URL is https;
- cookie parsing.

`app/web/auth.ts`: the login. `/drop [lane]` and `/review` in Telegram make
a `web_logins` row (`jti`, the whitelisted `next`, 10 minutes) and a jose
HS256 token `{ jti, next }` signed with `STUDIO_SESSION_SECRET`; the link is
`{STUDIO_PUBLIC_URL}/enter?t=<token>`. `/enter` checks the signature and the
expiry, spends the `jti` in one `UPDATE ... WHERE used_at IS NULL AND
expires_at > now` (single use, race-safe), sets `studio_session` (a jose
token `{ sub: "rye", csrf }`, 60 days, `HttpOnly`, `SameSite=Lax`, `Secure`
when the public URL is https) and the readable `studio_csrf` cookie, and
answers 303 to `next`. `next` must be `/drop`, `/review` or `/order`, or a
path under one, with an optional plain query: no scheme, no `//`, no `\`.
`/enter` allows 10 tries per IP per 10 minutes (in memory; one api replica).
Every `/api/` route needs the session; POST, PUT and DELETE also need
`x-studio-csrf` equal to both the `studio_csrf` cookie and the session's
`csrf` claim (double submit). One identity: Rye, the owner chat.

`app/web/drop.ts`: the routes (section 3). `app/web/routes.ts`: wires them,
for the api role and `all`, only when `STUDIO_SESSION_SECRET` is set.

`shared/orders.ts`: order rows and files, fingerprints, `trySubmit`, the
sweep. `shared/multipart.ts`: R2 multipart (create, sign part, list parts,
complete, abort, head, sign put) on `R2BlobStore`'s S3 client, behind a
`MultipartStore` interface the tests fake. `shared/blob.ts` gains `head` and
`delete`, and the endpoint from `R2_S3_ENDPOINT`.

## 3. The upload protocol

All JSON. `:id` is a ULID.

| Route | Does |
|---|---|
| `GET /api/session` | `{ csrf, lanes: [{ id, label, defaults }], lastLane, draft }`: the open draft, if any, so a reopened tab continues it |
| `POST /api/orders` | `{ lane, toggles }` to `{ orderId, seq }`, a `draft` |
| `GET /api/orders/:id` | the order and its files |
| `PUT /api/orders/:id` | `{ lane?, toggles? }` while a draft |
| `DELETE /api/orders/:id` | cancels a draft: aborts open multiparts, order `killed` |
| `POST /api/orders/:id/files` | `{ name, size, type, lastModified, fingerprint, role? }`; see below |
| `POST /api/files/:id/parts` | `{ parts: [n, ...] }` (at most 20) to presigned UploadPart URLs, 15 minutes each |
| `GET /api/files/:id/parts` | the finished parts, from ListParts |
| `POST /api/files/:id/complete` | `{ parts: [{ n, etag }] }`; see below |
| `POST /api/files/:id/abort` | aborts the multipart, file `aborted` |
| `POST /api/orders/:id/brief` | `{ text }` (at most 4000 characters) |
| `POST /api/orders/:id/submit` | sets `send_requested_at`; answers what it still waits for |

**Register a file** (`POST /api/orders/:id/files`), in this order:
1. The same order already has this fingerprint: that row again (a re-pick
   after a closed tab). Uploading: its `uploadId`, key and finished parts.
2. A complete or reused file anywhere with this fingerprint, whose upload is
   not failed or killed: a `reused` row linked to that `source_id`, nothing
   uploads ("Already in the Studio"). No second uploads row and no second
   transcription: the order reads its sources from `order_files.source_id`.
3. An `uploading` file with this fingerprint in an abandoned draft (no Send
   asked): the row moves to this order and resumes there.
4. Otherwise a new row: key `raw/{lane}/{orderId}/{fileId}.{ext}`,
   CreateMultipartUpload, part size 64 MiB. Sources are video, at most 5 GiB.
A `brief` file (role `brief`, audio, at most 25 MB) gets one presigned PUT
URL instead.

**Complete** (`POST /api/files/:id/complete`): the server lists the parts
itself and refuses (409, `short_part`, with the part numbers) unless every
part but the last is exactly 64 MiB and the sum is the file's size, so an
empty-body PUT (WebKit 319396) never completes. Then CompleteMultipartUpload
with the server's own ETags (the browser's list must match them), then HEAD.
A size mismatch after that (409, `size_mismatch`) deletes the object and
starts a fresh multipart; the page uploads the file again. Then, in one
transaction, the `uploads` row (`origin web`, `origin_ref web:<fileId>`,
`order_id`, `received`, `content_hash` null) and the file `complete`. A
complete that arrives twice answers the first result. The transcribe
scheduler picks the upload up; the story brain and cut schedulers skip any
upload with an `order_id` (`shared/queue.ts`).

**Uppy.** `@uppy/aws-s3` 6 dropped the per-step callbacks the M1 plan names;
it has one `signRequest(request)` hook and does every S3 call from the
browser. So: the page registers each file first and sets the Uppy file's
`s3Multipart` to the server's `{ uploadId, key }`, which makes Uppy take its
resume path for every file. `signRequest` maps each request to our server:
UploadPart to a presigned R2 URL (the only request that goes to R2), ListParts,
Complete and Abort to `/api/files/:id/s3/{parts,complete,abort}`, which
answer in S3's XML and call the same functions as the JSON routes. The
browser still only PUTs parts to R2; the server does everything else.
Uppy runs 3 files at a time, parts in order, retries 5xx and 429 itself.

**Send** may come before the last file finishes. The order moves to
`submitted` (in `shared/status.ts`) once Send was asked, every source file is
complete or reused (aborted ones don't count), there is at least one, and a
brief exists (text, or a complete voice file). Whichever event comes last
moves it: a complete, the brief, or Send.

## 4. The page

`web/` (Vite 8, React 19, TypeScript; built into `web/dist`, served by the api).
One screen, phone first (infrastructure.md 1.3), Field Journal tokens (kraft,
paper, ink, rust; Newsreader display, IBM Plex Mono labels), vendored fonts:
1. Lane chips, the last lane preselected (`/drop seeds` preselects SEEDS).
2. "Add videos": the Photos picker, multi-select. Each file is fingerprinted
   (WebCrypto) and uploads at once, three at a time, with a thumbnail, its
   size and a progress ring. "Already in the Studio" for a reused file.
3. The brief: hold to record (MediaRecorder, `audio/mp4` or WebM by
   `isTypeSupported`, at most 10 minutes) and a text box.
4. Toggles "shorts", "long-form", "rush", with the lane's defaults
   (`defaultFormats`: short for shorts; longform or episode for long-form).
5. Send, allowed while files upload.
A banner says "Keep this open until it says All safe in the Studio" and the
Screen Wake Lock API holds the screen while anything uploads (taken again
after the page comes back). After a lock the page retries every paused file.
A reopened tab continues the open draft and asks for the files it is missing.

## 5. Jobs, feedback, Telegram

- `multipart_sweep` (api, serial, hourly): aborts multiparts idle for 2 days
  (file `aborted`), kills drafts idle for 7 days (no Send asked) and tells Rye
  once in one line, and writes any brief feedback still owed.
- Feedback: the brief text and the brief's transcript become one
  `feedback_events` row (kind `taste`, stage `order`, target `order:<id>`,
  via `web`). Written at `submitted` when there is no voice brief; with one,
  once its transcript exists (the sweep looks each hour). Once per order.
- Telegram on `submitted`: "Order 14: 6 videos, 14.2 GB, brief: '<first 120
  chars>'. Planning now." A voice brief without a transcript yet reads
  "brief: voice note". `tg_ack_message_id` keeps the message id.
- `order.json`: 1.2 owns the schema and its helper; it isn't merged, so 1.1
  writes nothing to `orders/` and 1.2's migration step writes it for open orders.

## 6. Config

`STUDIO_PUBLIC_URL` (default `http://localhost:{PORT}`), `STUDIO_SESSION_SECRET`
(at least 32 characters; unset turns the web routes off and `/drop` says so),
`R2_S3_ENDPOINT` (default `https://{R2_ACCOUNT_ID}.r2.cloudflarestorage.com`).
`pnpm studio:link [next]` prints a one-time link from a local `.env`, so the
page can be tried without Telegram. `pnpm web:dev` runs Vite on 5173 with
`/api` and `/enter` proxied to the app on `PORT`; `pnpm web:build` builds
`web/dist`. The Dockerfile builds the page in a `web` stage and copies
`web/dist` into the runtime.

## 7. Tests (written first)

- `tests/unit/web-auth.test.ts`: a link works once, expires at 10 minutes, a
  bad signature fails, `next` outside the whitelist is refused at both ends,
  mutating routes need CSRF (header, cookie and claim), the rate limit.
- `tests/unit/multipart.test.ts` (fake S3): create, sign, resume by
  fingerprint returns finished parts, complete refuses a short part and a size
  mismatch, abort, reuse links the existing source, the brief PUT.
- `tests/unit/orders.test.ts` (MySQL): draft to submitted only when every
  source is complete and a brief exists; Send before the last file finishes;
  cancel; the sweep (2 days, 7 days, told once); the brief feedback once.
- `tests/unit/orders-migration.test.ts`: 0011's tables, the `web` origin, a
  row with `order_id`.
- `tests/unit/http.test.ts` (extended): params, prefix routes, static
  fallback, 405 and 404, headers, the 1 MB cap.
- `tests/unit/fingerprint.test.ts`: the page's fingerprint is stable and
  reads only the first and last MiB.
- `tests/acceptance/18-drop-order.test.ts`: three fake files through the HTTP
  routes, parts PUT to the fake S3; uploads rows with `origin web`;
  transcribe jobs queue; story brain and cut do not; the Telegram ack.
- `tests/unit/roles.test.ts`: the api also claims `multipart_sweep`.
- Manual, on Rye's iPhone: spike S3 (section 1).

## 7b. Built (2026-11-17)

- Everything above is built and tested. `pnpm drop:dev` was run in a
  browser at phone size: login link, three files (one of two 64 MiB parts)
  through real Uppy, a typed brief, Send, "All safe in the Studio", the ack
  printed; a reload continued the open draft. No CSP errors.
- **Telegram's in-app browser** keeps its own cookies, so a link opened there
  signs in that browser only. The `/drop` reply tells Rye to long-press and
  pick Open in Safari; spike S3 confirms which one he uses.
- **Decisions for the coordinator:**
  1. Uppy 6 has no per-step callbacks (section 3): S3-shaped server routes
     behind `signRequest`. The browser still only PUTs parts to R2.
  2. Reuse links `order_files.source_id` to the existing upload: no second
     uploads row, no second Deepgram bill. 1.2 reads an order's sources with
     `sourcesOf()`, not `uploads.order_id` (which names the first order only).
  3. `Deps` gains `multipart` (`app/context.ts`, block `// M1 1.1: drop`).
  4. Before 1.2 merges, a submitted order just waits: the ack says "Planning
     now" as the plan words it, and `order.json` is 1.2's to write.
  5. Migration renumbering at the 0.8 rebase (section 0).

## 7c. After the security review (2026-11-17)

- A removed file picked again whose upload is alive goes back to complete
  (or reused): no multipart, nothing sent. Every restart (R2 lost the
  upload, a size mismatch, a removed file whose upload died) opens its
  multipart at a fresh key under the order's own prefix, never another
  order's. A broken object is deleted only when no uploads row or other file
  points at it.
- UploadPart and the brief's PutObject sign Content-Length, so R2 refuses a
  PUT of any other size before it lands. The ListParts size check stays.
- At most 12 videos an order and 3 open drafts (one identity, so per session
  and overall are the same).
- GETs change nothing: `GET .../parts` answers `upload_gone`, and the page
  registers the file again (a POST) to start it over at its new key.
- `/enter` counts the rightmost X-Forwarded-For hop (Railway's edge appends
  it), then X-Real-IP; the limiter holds at most 10,000 addresses, oldest out.
- Sessions carry an epoch (`app_state` `web:session_epoch`); `/drop
  logout-all` raises it and every older session stops at once. On https the
  cookies are `__Host-studio_session` and `__Host-studio_csrf`.
- With `STUDIO_SESSION_SECRET` set, the boot stops unless `STUDIO_PUBLIC_URL`
  is set and https (plain http only for localhost, for local tests).
- The sweep's line says how many uploads it stopped and how many finished
  videos stay.
- **The localhost origins in the R2 CORS rule (section 8 step 4) come out
  once local testing is done.** They let any page on this machine's
  localhost use presigned URLs it holds; nothing else.

## 8. Rye's steps for this package

1. Railway, studio-api, Settings, Networking, Custom Domain: add `studio.multiplayer.earth` and copy the target it shows.
2. Namecheap, multiplayer.earth, Advanced DNS: add a CNAME, Host `studio`, Value the Railway target, TTL Automatic (and the TXT record if Railway shows one).
3. Railway, all three services: add `STUDIO_PUBLIC_URL=https://studio.multiplayer.earth` and `STUDIO_SESSION_SECRET=${{secret(48)}}` (the same value on each). Until DNS works, use the Railway domain of studio-api as `STUDIO_PUBLIC_URL`.
4. Cloudflare R2, the Studio bucket, Settings, CORS policy: paste `[{"AllowedOrigins":["https://studio.multiplayer.earth","https://<studio-api>.up.railway.app","http://localhost:3000","http://localhost:5173"],"AllowedMethods":["PUT","GET","HEAD"],"AllowedHeaders":["*"],"ExposeHeaders":["ETag"],"MaxAgeSeconds":3600}]` with the studio-api Railway domain filled in. The last two are for local tests only: take them out once local testing is done.
5. R2 lifecycle: abort incomplete multipart uploads after 2 days (whole bucket).
6. R2 lifecycle: prefix `raw/`, Infrequent Access at 30 days, delete at 180 days.
7. The spike S3 test in section 1, on your iPhone.

## Handoff Breakdown

| YOU (Rye) | CLAUDE CODE | WAITING ON YOU |
|---|---|---|
| Section 8 steps 1 to 6; spike S3 (section 1) | Build and test 1.1; the schema-only merge on day 1; rebase onto 0.8 and renumber if needed | DNS and the secret, so the link points at a working page; the spike S3 result |
