# WP 1.6b: the packaging station

*Plan, 2026-11-18. Refines `docs/plans/m1-drop-and-uplevel.md` 1.6b without
changing its contracts. Built on the base with 1.1 to 1.4, 1.6a and 1.7
merged; 1.5 (render) and 1.8 (QC) are not merged, so packaging reads a
render through one narrow interface and is tested against fakes.*

## What it builds

Per piece in the making, after its variants pass QC (step `package`, after
1.8's `qc_variants`), one package per platform for its current EDL version:

1. **Copy** (`copy.ts`, `prompts/package.md`): one capped `package` agent run
   per piece in the lane's voice, with that lane's bible and its
   `package`-stage lessons per platform, and kayfabe.md only in Divine Union.
   Per platform: title, description, hashtags, first comment, alt text. A
   search lane (Regen Civics) also names one search phrase. YouTube's
   localized fields stay empty in M1.
2. **Lint** (`lint.ts`): the profile's limits (YouTube description in bytes,
   `<` and `>` in YouTube titles, Instagram's 5 hashtags, YouTube's 3, X's
   280 with the hashtags counted inside the post), no em-dash, the search
   phrase in the first 50 characters of the title (or the caption where there
   is no title) for Regen Civics. Divine Union's rules are
   `lintPackageFields()` in `shared/kayfabe.ts`, extended here: any
   `EXPLICIT_TELL` word, a link to Rye's real identity, and a first comment
   with a price, a booking word or a link are refused; a plausible price and a
   health claim are flags. A failed lint retries once with its errors, then
   code trims deterministically and the package carries a `trimmed:` note.
3. **Captions files** (`captions-files.ts`): SRT and VTT from the variant's
   `cues.json` for the platforms with a captions file in their profile.
4. **Chapters** (`chapters.ts`): from the EDL's `chapters` on the long-form
   version's timeline: first at 00:00, at least 3, each at least 10 s, else
   none. Written into the description.
5. **Cover** (`cover.ts`, job `cover` on the render role): candidate moments
   in word gaps of the master, scored on sharpness and face size and
   position, three picked; the lane's cover template renders a 1080x1920 cover
   (title and face inside the central 1080x1440) and, for long-form, three
   1280x720 thumbnails. TikTok gets `cover_timestamp_ms`.
6. **Truthful declarations**: `ai_label` is true exactly when an EDL asset is
   `ai_generated` (computed, never typed); made for kids and paid placement
   from the lane bible (`Made for kids:`, `Paid placement:`).
7. **Posting time** (`schedule.ts`): a suggestion only (posting is M3): the
   next free slot inside the piece's `post_window` and the profile's
   `idealPostWindows`, in `TZ`, never within 20 hours of another package on
   the same lane and account.
8. **Zip** (`zip.ts`, job `package_zip` on the render role, on demand): the
   file, cover, `caption.txt`, captions files and `meta.json` under
   `packages/{orderId}/`.

## Decisions

- **Which platforms.** Only the platforms the piece's spec names that the
  lane's bible lists and the EDL has a version for. The lane x platform map
  is on hold (Rye, 2026-11-17): packaging never adds a platform or an account.
  Divine Union never gets a LinkedIn package (Rye's LinkedIn carries
  regenerative content only), checked in code.
- **What packaging reads from a render** is `PackageRenderSource`
  (`stations/16-package/render-source.ts`): the piece's done renders of an EDL
  version (id, role, platforms, hook and length, final key, cues key, size,
  fps), the cues of one render, and stills of the master at given times with
  their sharpness and face box. The cover image comes from a `CoverRenderer`;
  `hyperframesCovers()` adapts 1.5's `GraphicsRenderer` (its `renderWindow`,
  one frame) to it over this package's cover templates. In the app both
  come from `sources.ts`: `RendersTableSource` (`renders.ts`) over 1.5's
  renders table and HyperFrames through `Deps.graphics`. A piece with no
  finished render of its version (an EDL that failed Check is never
  rendered) passes the step with a log line.
- **Cover templates** live where 1.5 keeps the lane looks:
  `stations/14-render/graphics/templates/<lane>/cover/style.css`, with the
  shared skeleton in `templates/shared/cover/index.html`. No cover says
  "comedy"; the Divine Union look stays in its own folder.
- **Status.** A package row is `draft` until its cover job has run, then
  `ready`. G-final's Approve sets the piece's packages `approved`, or
  `excluded` for each platform turned off (`shared/packages.ts`
  `settlePackages`, called from 1.7's approve effect).
- **Edits.** Rye's edits go in `edited` (field to text); what a package says
  is `fields` with `edited` on top. Only the text fields are editable
  (title, description, hashtags, first comment, alt text); the declarations
  are never shown as editable. Every edit is linted again in full and its
  before and after go to `recordFeedback()` (1.7's route already does this).
- **Money.** The package run reserves through the ledger with `maxTurns` 3
  and `maxBudgetUsd` 0.2 (the estimate's `RUN_CAPS_USD.package`), under the
  job's paid-call key, and its parsed output is checkpointed in R2
  (`orders/{orderId}/package/{pieceId}/calls/...`, `shared/checkpoint.ts`,
  the same file as 1.8's) so a retry never pays twice. The lint retry is the
  second paid step.

## Files

`stations/16-package/`: `copy.ts`, `lint.ts`, `captions-files.ts`,
`chapters.ts`, `cover.ts`, `schedule.ts`, `zip.ts`, `render-source.ts`,
`renders.ts`, `sources.ts`, `station.ts`, `steps.ts`, `review.ts`
(`withPackages` for 1.7's room);
`shared/packages.ts`; `shared/checkpoint.ts` (identical to 1.8's);
`app/package-jobs.ts`; `prompts/package.md`; the cover templates;
`drizzle/0018_packages.sql` (after 1.5's 0017_renders; regenerated as
0019 once 1.8's 0018_qc merges first).

Hot-file blocks (`// M1 1.6b: package`): `shared/jobs.ts` (`package`,
`cover`, `package_zip`), `shared/db/schema.ts`, `shared/agent.ts`
(`package`), `app/worker.ts`, `stations/10-plan/flow.ts`, `app/context.ts`
(`packageRenders`, `covers`), `app/main.ts` (`withPackages`),
`shared/stations.ts` (`package` built).

## Tests

`package-lint`, `captions-files`, `chapters`, `schedule`, `cover`, `zip`,
`package` (fake agent: lane walls, the AI label from assets, made for kids
from the bible, retry then trim), `package-review` (the room's edits on real
rows, settle on Approve), `package-renders` (1.5's rows, cues, stills),
`tests/acceptance/25-package.test.ts` (an order through the flow: 1.5's
render jobs on their fakes, then a lint-clean package per platform read back
from the renders table, covers through HyperFrames' fake).

## As built (2026-11-19, rebased onto 1.5)

**Wired to 1.5.** `stations/16-package/renders.ts` `RendersTableSource`
implements `PackageRenderSource` over 1.5's renders table:

```ts
rendersOf(pieceId, edlVersion)  // 1.5's rendersOf(): done rows with a file, the newest attempt per variant, master first
cuesOf(render)                  // getJson(cues_key).cues, 1.5's { schema: "cues/1", fps, cues }
framesAt(render, times)         // ffmpeg -ss on the final file (a presigned link, or renderResolve): a JPEG under
                                // packages/{orderId}/{pieceId}/e{v}/stills/, and a bgr24 frame at the face
                                // model's size for sharpness (Laplacian variance, v/(v+100)) and the largest face
```

Covers are `hyperframesCovers(Deps.graphics ?? new HyperframesCli(), {
fontsFor })` with the brand kits' vendored fonts (`sources.ts`). Both reuse
1.5's `renderTools`, `renderResolve` and `graphics`, so tests run the whole
flow on 1.5's fakes; `Deps.packageRenders` and `Deps.covers` remain for
tests that pass their own. The cover templates are new files beside 1.5's
lane looks and copy its `templates/shared/gsap.min.js`.

**Step order with 1.8.** `PIECE_GROUPS` (1.2) is `... render_variants,
qc_variants, package, review`. This package registers `package` in its own
block in `stations/10-plan/flow.ts`; 1.5 registers its render steps there and
1.8 its QC steps in `app/order-jobs.ts`. Registration order doesn't matter:
the groups run by name, so `package` always waits for `qc_variants`.

**Joining 1.7's package editing.** `withPackages(source, config)`
(`stations/16-package/review.ts`) wraps any `ReviewSource`: `Materials.platforms`
come from the packages table (the wrapped source's media kept per platform),
and `editPackage` writes the edit into `edited`, lints the package again in
full (`relintRow`: profile limits, the lane's rules, the search phrase) and
clears its zip. 1.7's route is unchanged apart from its lint prefixes
(`PACKAGE_LINT_PREFIXES` from `shared/kayfabe.ts`): it still refuses a
Divine Union tell (422) with `lintPackageFields`, now extended here, and still
records each field's before and after with `recordFeedback()` (stage
`package`, the platform, target `package:<id>`). The Approve effect
(`shared/piece-gate.ts`) calls `settlePackages()`. `app/main.ts` sets
`review: withPackages(noMaterials, config)`; with 1.8 it becomes
`withPackages(withQc(noMaterials, ...), config)`.

**Migration.** `0018_packages`, generated after 1.5's `0017_renders`. 1.8
merges first with `0018_qc`, so at this branch's merge delete
`0018_packages.sql`, its snapshot and its journal entry, take 1.8's, and run
`pnpm db:generate --name packages` to get `0019_packages`.
`shared/checkpoint.ts` is byte-identical to 1.8's, so their adds merge clean.

**Other hot files.** `shared/jobs.ts` (`package` worker, `cover` and
`package_zip` render), `shared/agent.ts` (`package`), `shared/stations.ts`
(`package` built, recipe `claude@1` on `package.md`), `app/worker.ts`
(`PACKAGE_SPECS`), `app/context.ts` (`packageRenders`, `covers`),
`app/web/routes.ts` (`POST /api/packages/:id/zip`), `shared/pieces.ts`
(`piece.json` gains `packages`; the driver passes `db`).

## Deferred

- Posting itself, Amora's own accounts, trial reels and Test & Compare
  uploads: M3.
- A zip button in the room: the route exists (`POST /api/packages/:id/zip`);
  the page doesn't draw it yet.
- Cover A/B learning from performance: M4.
