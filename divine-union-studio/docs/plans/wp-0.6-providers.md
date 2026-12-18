# WP 0.6: the provider layer

*2026-11-17. Board row 0.6. Sources: `docs/plans/2026-11-17-the-studio.md`
sections 6, 7 and 10; `docs/plans/2026-11-08-film-studio.md` 4.4;
`docs/research/2026-11-08/video-models.md` 3 and 5;
`docs/research/2026-11-08/audio.md`; `docs/research/2026-11-17/enhance.md`
1 and 5. Model ids checked against each provider's free model list on
2026-11-17 (Gemini `GET /models`, fal `GET /v1/models`, Replicate
`GET /v1/models/{owner}/{name}`).*

## Goal

One provider layer that every paid generation or enhancement call goes
through. Models swap by a one-line route change, spend is always reserved
in the ledger first, and a retry never pays twice.

## The shape

```
station  ->  providers.video.generate("performance", input, call)
                 |  route table (shared/providers/routes.ts): provider, model, params, price
                 |  provider_calls row (idempotency key -> provider job id)
                 |  ledger: reserve estimate -> settle actual (or estimate) / release
                 |  per-provider semaphore
                 v
             adapter (replicate | fal | gemini | elevenlabs | auphonic | modal)
                 |  submit -> poll -> outputs
                 v
             R2 copy of every output  ->  ProviderResult { assets[r2Key,url], costUsd, providerJobId }
```

`call` is `{ lane, purpose, key, signal, subject?, jobId? }` on every
method. `key` is `paidCallKey(job, step)` from shared/jobs.ts.

## Interfaces (shared/providers/types.ts)

- `ImageGen.generate({ prompt, refs?, count?, aspectRatio? })`. With refs the
  route's `image.withRefs` op (an edit model) runs.
- `VideoGen.generate`, `imageToVideo`, `transform` (v2v), `extend`; each
  takes `{ prompt, durationSec?, aspectRatio?, image?, video?, refs? }`.
  `submit()` is the async form: it returns `{ state: "running", callId }`
  and a `provider_poll` job finishes it.
- `Voice.tts({ text, voiceId })`, `Voice.isolate({ audio, durationSec })`.
- `Music.compose({ prompt, durationSec, instrumental? })`.
- `Sfx.generate({ prompt, durationSec })`.
- `Enhance.clean({ audio, durationSec, preset? })` (Auphonic).
- `Gpu.run({ app, fn, input, estimateSec })` (Modal, a stub that refuses
  until it is built).
- `Embed.embed({ texts })` (Gemini embeddings), returning vectors, no assets.

Every result: `{ route, provider, model, providerJobId, assets: [{ r2Key,
url, contentType }], costUsd, estimateUsd, data? }`. Media inputs are a
`MediaRef`, `{ r2Key }` or `{ url }`; the layer turns an r2Key into a
presigned link before the adapter sees it.

Errors (shared/providers/errors.ts), all `ProviderError` with `provider`,
`status` and `providerJobId`:
- `ProviderRefused`: the provider said no before doing work (4xx: bad
  input, bad key, no credit, moderation, a route that can't do the op, a
  provider with no key set). Reservation released.
- `ProviderRateLimited`: 429, with `retryAfterMs`. Reservation released.
  Also thrown when another run is submitting the same key right now.
- `ProviderFailed`: 5xx, a job that failed, an answer we can't read.
- `ProviderTimedOut`: past the route's `maxWaitMs`, measured from submit.
- `BudgetExceeded` passes through from the ledger untouched.

## The routing table (shared/providers/routes.ts)

Prices are "check monthly" (a comment on the table, and `checkedOn` on
each route). Defaults from the November 8 table, with ids verified live:

| Route | Provider | Model | Price |
|---|---|---|---|
| cheap | gemini | `gemini-omni-1.2-flash` at 360p | $0.023/s |
| general | fal | `alibaba/wan-3.0/text-to-video` (i2v: `alibaba/wan-3.0/image-to-video`), 720p | $0.10/s |
| performance | replicate | `bytedance/seedance-2.5`, 720p | $0.2312/s |
| transform | fal | `kling/v4/video-to-video/edit` | $0.28/s |
| wide | replicate | `luma/ray-3.2`, 720p, 21:9 | $0.06/s |
| stills | fal | `bytedance/seedream/v5/pro/text-to-image` (refs: `.../v5/pro/edit`) | $0.04/image |
| voice | elevenlabs | `eleven_v4` | $0.08/1K chars |
| isolate | elevenlabs | audio isolation | $0.12/min |
| music | elevenlabs | `music_v2_5` | $0.15/min |
| sfx | elevenlabs | `eleven_text_to_sound_v3` | $0.12/min |
| enhance | auphonic | production with denoise and leveler | $0.0204/min ($1.22/h) |
| embed | gemini | `gemini-embedding-2` | $0.15/1M tokens |
| gpu | modal | (stub) L4 | $0.000222/s |

`isolate`, `embed` and `gpu` are added to the ten routes the brief names,
because each has its own model and price.

A route is `{ provider, model, params, inputs, price: { usd, per },
maxWaitMs, ops?, candidate? }`. `inputs` maps our field names to the
model's (`image` -> `start_image_url` on fal Wan). `ops` overrides model,
params or inputs per op. Changing a model is one line.

## The call, step by step (shared/providers/layer.ts)

The rule behind every step (review, 2026-11-17): "maybe spent" is never
"spent nothing". Only a call that never left is released.

1. Look up `provider_calls` by key.
   - `succeeded`: return the saved result. Nothing is paid.
   - `running` (has a provider job id): poll it. Nothing is paid.
   - `failed`, `timed_out`: rethrow the saved error. Money may have been
     spent, so the same key never submits again. A new try needs a new key
     (`/retry` makes a new job, so it gets one).
   - `refused`, `rate_limited`, `interrupted` (stopped before anything was
     sent): nothing was spent; submit again.
   - `submitting` for under `STALE_SUBMIT_MS` (30 minutes): another run
     holds it, `ProviderRateLimited`. Older: that run died mid-submit and
     the request may have gone out, so the call fails at its estimate and
     never resubmits. The provider_poll scheduler sweeps these too, so no
     reservation stays open.
2. Price it. A paid route with nothing to price (no length, no images, no
   text) is refused before any money moves; a real but tiny estimate is
   booked at $0.000001. Music with no length is made and priced at 30 s.
   Isolation and Auphonic on audio we hold are priced at its real length
   from ffprobe; a link we don't hold needs the caller's length; with
   neither, refused.
3. Take the provider's semaphore slot.
4. Claim the row as `submitting`, then `reserve()`. The loser of a same-key
   race never touches the ledger. A refused reserve (BudgetExceeded) takes
   the claim back.
5. Submit on the route's own `submitTimeoutMs`, not the shutdown signal, so
   a synchronous call (audio, an Omni video) finishes while the process
   drains. Every route's submit timeout is under `STALE_SUBMIT_MS`. A stop
   before the request goes out is `interrupted`, released. Once it may have
   gone out, anything but a clear refusal or rate limit (a timeout, a 5xx,
   a dropped connection) is `failed` at the estimate.
6. Save the provider job id (`running`) before any polling, retried with
   backoff. If it never lands, the call fails at its estimate and Rye hears
   once (`LayerDeps.alert`).
7. Poll every `pollMs`. The deadline (`maxWaitMs` from submit) is checked
   after each poll, so a job done on its last look is kept. Past it:
   cancel (best effort), settle at the estimate, `timed_out`.
8. Done: copy each output to R2 (`providers/<lane>/<callId>/<n>.<ext>`),
   then settle at the real cost, then mark `succeeded`. Exactly one
   poller wins the `running -> succeeded` update and settles.

Cost: the adapter's reported `costUsd`, else reported `units` times the
route price (Gemini tokens, Auphonic's `used_credits`, ElevenLabs
characters), else the estimate. A provider-side failure settles at the
estimate, except fal, which doesn't bill failures (`chargedUsd: 0`).

An abort (shutdown, a lost lease) mid-poll leaves the row `running` and the
reservation open, so the job's retry polls.

**Downloads** (shared/providers/download.ts). https only; each provider's
own file hosts (Replicate: replicate.delivery and subdomains; fal:
fal.media, its subdomains, storage.googleapis.com; Gemini:
generativelanguage.googleapis.com, storage.googleapis.com; ElevenLabs: its
API host; Auphonic: auphonic.com); never an internal, loopback or
link-local address, by IP or by DNS; redirects followed by hand with every
hop checked, and a key header only for the provider's own host. Outputs
must be media and are capped (`PROVIDER_MAX_VIDEO_MB`, default 2 GB;
`PROVIDER_MAX_AUDIO_MB` and `PROVIDER_MAX_IMAGE_MB`, default 200 MB). An
output we won't take fails the call at its cost. Every API request carries
`redirect: "manual"`, so a key never follows a redirect. An adapter that
can't fetch our own input refuses: nothing reached the provider.

## Jobs

`provider_poll`, on the worker role (ROLE_OF_KIND). `submit()` saves the
row in `job` mode and ensures a `provider_poll` job for it (a child of the
caller's job when `parentJobId` is given, so the parent waits through
fan-in). Each run polls once; still running is `defer` by the route's
`pollMs` (attempts don't count). The scheduler also adopts inline calls
whose poller went quiet for 10 minutes, so no reservation stays open
forever. A dead poll job fails its call at the estimate.

## Shadow mode (for 0.8)

A route can name `candidate: { provider, model, params?, inputs?, price }`.
`runWithShadow(route, op, input, call)` runs the route and its candidate at
once, the candidate under `key:shadow`, both through the ledger, and
returns `{ primary, candidate }`, each tagged `{ role, provider, model, ok,
result | error }`. No route sets a candidate yet.

## Semaphore

In-process, per provider, held from submit through the last poll of an
inline call (and only around submit for `submit()`). Defaults: replicate 5,
fal 4, gemini 4, elevenlabs 3 (Creator plan), auphonic 2, modal 2.

## Adapters (shared/providers/adapters/)

- **replicate**: `POST /v1/models/{owner}/{name}/predictions`, `GET
  /v1/predictions/{id}`, `POST .../cancel`. Bearer token. Check: `GET /v1/account`.
- **fal**: `POST https://queue.fal.run/{model}`; the returned `status_url`,
  `response_url` and `cancel_url` are saved (status and result use the
  owner/app path, not the full id). `Authorization: Key`. Check: `GET
  https://api.fal.ai/v1/models?limit=1` (401 on a bad key).
- **gemini**: `x-goog-api-key` header only, never `?key=`. Image:
  `:generateContent` with `responseModalities: ["IMAGE"]`. Embeddings:
  `:batchEmbedContents`. Omni video: `POST /v1beta/interactions` (documented
  at aistudio.google.com/docs/omni), synchronous, `delivery: "uri"`, then
  the Files API until `ACTIVE`, downloaded with the same header. Extend
  passes the earlier video. Check: `GET /v1beta/models?pageSize=1`.
- **elevenlabs**: `xi-api-key`. TTS `POST /v1/text-to-speech/{voice}`,
  isolation `POST /v1/audio-isolation` (multipart), SFX `POST
  /v1/sound-generation`, music `POST /v1/music`. All synchronous; the
  `request-id` header is the job id. Check: `GET /v1/user/subscription`.
- **auphonic**: `Authorization: bearer`. `POST /api/productions.json`, then
  `POST /api/production/{uuid}/start.json`, poll `GET
  /api/production/{uuid}.json` (status 3 done, 2 error), download
  `output_files[].download_url` with the header, cost from `used_credits`.
  With no `AUPHONIC_API_KEY`, `Enhance.clean` is a no-op: it returns the
  input as is, costs nothing and writes nothing to the ledger.
- **modal**: a stub that refuses ("Modal isn't set up yet").

Every error message is a short one-line excerpt of the answer, with every
key scrubbed out.

## Data (shared/db/schema.ts + drizzle/0009_providers.sql)

```
provider_calls  id, idempotency_key (unique), lane_id, purpose, route,
                provider, model, op, mode (inline|job), status, provider_job_id,
                handle json, ledger_key, estimate_usd, cost_usd, assets json,
                data json, error, error_kind, subject, job_id, attempts,
                submitted_at, deadline_at, finished_at, created_at, updated_at
index (status, provider), index (status, mode, updated_at)
```

Numbered 0009, generated after 0.7's `0008_memory` (the branch is rebased
onto the Studio branch with 0.4 and 0.7 merged).

## Config and wiring

- `shared/config.ts`: optional `REPLICATE_API_TOKEN`, `FAL_KEY`,
  `GEMINI_API_KEY`, `ELEVENLABS_API_KEY`, `AUPHONIC_API_KEY`; `config.providers
  = { keys, routes }`.
- `app/context.ts`: `Deps.providers`, built in `app/main.ts` from real
  adapters, in tests from fakes.
- `app/worker.ts`: the `provider_poll` spec in SPECS.
- `pnpm smoke` and `/check`: one free call per configured provider; the
  line is `<provider>: OK` or the error.

## Tests (all offline)

- `tests/helpers/fake-providers.ts`: a fake adapter per provider, scripted
  (submit result, poll sequence, errors), counting submits and polls.
- `tests/unit/providers-layer.test.ts` (MySQL): reserve before submit,
  settle at real cost or the estimate, release on refusal and rate limit,
  a retry polls the stored job id and never resubmits, a saved success is
  returned free, failed rethrows, timeout settles and cancels, abort keeps
  the reservation, the semaphore caps concurrency, outputs land in R2,
  shadow mode returns both tagged, no Auphonic key is a no-op.
- `tests/unit/providers-routes.test.ts`: every route names a known provider,
  a price and a unit; estimates; ops overrides.
- `tests/unit/providers-contract.test.ts`: each real adapter against
  recorded HTTP fixtures (`tests/fixtures/providers/*.json`) through a
  fetch that only replays them: request URL, method, headers (Gemini key
  in the header and never in the URL), body mapping, polling, error
  mapping, key scrubbing.
- `tests/unit/provider-jobs.test.ts` (MySQL): `submit()` makes a poll job;
  the job defers while running and finishes the call; the sweep adopts a
  quiet inline call.
- `roles.test.ts` and `smoke.test.ts` extended for the new kind and checks.

## Out of scope

Runway, Beeble, Higgsfield, lip-sync, matte and upscale adapters (the
interfaces leave room); the 0.8 side-by-side review; real Modal jobs.
