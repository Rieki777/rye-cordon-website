# WP: the Resolve room (EDL export to DaVinci Resolve, and finals back)

*2026-11-23. Branch `claude/wp-resolve-export`, cut from
`claude/divine-union-starter-kit-xc4lb4`. Deferred in
`docs/plans/2026-11-21-upgrades-v2.md` ("EDL export to DaVinci Resolve
(FCPXML or OTIO)"); Rye said build it now.*

Rye and his partner want to finish some Studio cuts by hand in DaVinci
Resolve on her laptop (Mac or Windows; free Resolve, or Resolve Studio 21.1+
with its built-in MCP server so Claude can drive it there). Two halves:

1. **Out:** an "Open in Resolve" bundle for any piece whose EDL passed Check.
2. **Back:** the finished video comes back with `#final 14-2` and rejoins the
   loop (review, post today, Mark posted, numbers), recorded as hand-finished.

Code: `stations/18-resolve/`, jobs in `app/resolve-jobs.ts`, the gate in
`shared/final-gate.ts`. Setup for her laptop: `docs/setup/resolve-room.md`
and `resolve-room/CLAUDE.md`.

## Part 1: the bundle

`/resolve 14-2` (or the post today card's **Open in Resolve** button) queues
one `resolve_export` job (render role: it moves gigabytes of media, like
`package_zip`). The job builds the zip and Rye gets three lines: the link,
its size and expiry, and how to open it. A bundle already made for the
piece's current EDL version is linked again at once; `/resolve 14-2 new`
makes a fresh one.

What the zip holds:

| file | what |
|---|---|
| `README.txt` | three steps for Resolve, three for Kdenlive, what the timeline leaves to the finish, Divine Union's rules, how to send it back |
| `studio.json` | `resolve-bundle/1`: piece code and id, lane, EDL version, platforms, the files, `return: "#final 14-2"` |
| `brand.json` | the lane's resolved brand kit (colors, fonts, captions), as the Studio renders with it |
| `timeline-<platform>.fcpxml` | one per platform version in the EDL |
| `timeline-<platform>.otio` | the same timeline in OpenTimelineIO JSON |
| `captions-<platform>.srt` | the words on screen (`captionCues`, via packaging's `toSrt`) |
| `media/` | every file the timelines name: picture (mezzanine, enhanced windows, or the raw upload), voice (the FLAC or enhanced windows), the bed |

How the timelines are made (`stations/18-resolve/timeline.ts`): each
platform version is planned with the renderer's own `planVariant`
(`stations/14-render/plan.ts`), so the bundle uses exactly the media pieces,
source times and frame counts the Studio renders, behind the same refusals
(`edlRefusal`: Check must have passed, the EDL must be the piece's, the lane
wall). From the plan:

- **V1 picture**: each segment's picture pieces, end to end on whole frames.
  A piece's file start is where its first (rounded) frame sits in its file.
- **V2 fills**: one named placeholder per planned fill ("FILL f1 (broll):
  hands over a singing bowl"), nothing in it.
- **A1 voice**: each segment's voice pieces from the voice's own file, so the
  camera's sound stays out, as in the Studio's mix. Silence is a gap.
- **A2 music bed**, when the EDL has one: looped at the bed's length, as the
  mix loops it, at the gain the mix sets it (`bedGain`: from its loudness to
  the leveled voice plus `bed_db`).
- **Markers**: the hook (its card text, on-screen text, cold open), every
  item the Studio draws on top (from the render's graphics layout: hook
  card, lower thirds, end card, on-screen and ending text), each fill as long
  as it runs, chapters, the ending, and every Check warning and kayfabe flag.

The zip streams from disk to R2 (`zipToFile`, which now writes Zip64 past
4 GB: an hour of mezzanine can pass it; a package zip is byte for byte as
before). It lives at `review/resolve/{orderId}/{pieceId}/e{v}-{stamp}.zip`,
so R2's existing 60-day `review/` rule clears it with no new lifecycle step.
The link is a presigned GET for 7 days (the most SigV4 allows) and needs no
Studio login, so Rye can forward it. `app_state` `resolve_bundle:<pieceId>`
remembers the last bundle.

### Formats, and why

- **FCPXML 1.9** for Resolve's File > Import > Timeline. 1.9 is the oldest
  version with `<media-rep>`, and Resolve has imported it since 17.4
  (Blackmagic forum, 2021, "Resolve and fcpxml 1.9 and 1.10": 1.9 imported
  through File > Import > Timeline while 1.10 did not yet). Resolve 18 to 20
  import 1.9 and newer, so 1.9 is the conservative pick. The picture is the
  primary storyline; voice (lane -1) and bed (lane -2) are connected clips,
  timed on 48 kHz samples; the bed's level is `<adjust-volume>`. Fills are
  markers only in FCPXML: an empty secondary storyline is the import most
  likely to fail, so it isn't written. Format `FFVideoFormatRateUndefined` at
  the platform's size (1080x1920 for vertical) and the EDL's rate
  (`frameDuration="1/30s"`, `1001/30000s` for 29.97).
- **OpenTimelineIO JSON** (`Timeline.1`, `Clip.2`, `Gap.1`, `Marker.2`) for
  Kdenlive (free, Windows and Mac) and Resolve 18.5+. Written by hand in the
  schema; `pnpm otio:validate <folder>` reads the files back with the real
  `opentimelineio` package through `uvx` (Python 3.12: opentimelineio has no
  wheel for 3.14 yet). Run once on 2026-11-23 against a sample timeline
  (picture, fill, voice, a looped bed): opentimelineio 0.18.1 read it, every
  track within the timeline, every media path present. The test suite never
  needs Python.
- **SRT** for captions: Resolve and Kdenlive both import it as subtitles.
- **FLAC** for the voice: Resolve decodes FLAC (since 15; listed in
  Blackmagic's 16.2 codec list). Known Resolve 19 trouble is with 24-bit
  5.1 and 7.1 FLAC only; the Studio's are 48 kHz stereo or mono.

## Part 2: finals come back

A video sent to the bot with the caption `#final 14-2` (or `#final 14-2
tiktok`) is that piece's hand-finished master (`stations/18-resolve/final.ts`):

1. **Intake** (the inbound handler, before any upload or #bed handling).
   One-line refusals that change nothing: not a video, no piece in the
   caption, an unknown piece, a lane tag that isn't the piece's (`#civics` on
   a Divine Union piece), a piece that isn't approved yet ("Approve its
   Studio cut first"), a platform it doesn't post to (Divine Union never
   LinkedIn), the same file twice. Otherwise a `renders` row (role variant,
   variant key `final-<platform>`, flags `hand_finished` and
   `final_from:<who>`) and a `final_capture` job.
2. **Platforms.** Named: that one. Default: every approved package whose
   Studio render has the first package's shape (9:16 or 16:9), so one
   vertical finish stands in for TikTok, Reels and Shorts.
3. **`final_capture`** (api, like capture: in big-file mode the file sits on
   the api's own Bot API server): Telegram to `final/{order}/{piece}/final-<platform>-e{v}-h{n}.mp4` (kept, no lifecycle rule), then `final_check`.
4. **`final_check`** (render): probed (a file that isn't a video fails the
   row and Rye hears why), the row done with the probe's size, rate and
   length, the existing technical QC (`runQcJob`, the same checks as any
   Studio render, against the piece's EDL), then the packages swapped: each
   target package plays the final, goes back to `ready` (off the post today
   list), its zip cleared, and its package lints run again (`relintRow`:
   the kayfabe and tell lints on Divine Union) with a `final:` note.
5. **The card**: the video itself (a link when it's too big for Telegram),
   its length, size and rate beside the Studio cut's, QC's verdict, the
   package checks, and two buttons, **Approve final** and **Keep Studio
   cut**. It is a `fine_cut` gate (the kind already in the schema), decided
   through `decideGate()` (`shared/final-gate.ts`). Approve: the packages are
   approved again on the final; the post today list and its zip use it.
   Keep Studio cut: the packages go back to the Studio's render, approved,
   and the final's row is set aside (`failed`, "Rye kept the Studio cut").
   Nothing approves a final by itself, so a long-form final always has Rye's
   Approve on that cut (CLAUDE.md rule 3); the card says so for long-form.
6. **The record.** The renders row is the record: packages, the post today
   zip and `posts` reach it through `packages.render_id`. Rye's tap is a
   `feedback_events` row (taste, stage edit, target `render:<id>`): kept as
   a record when bare, read by the lessons run when he adds words. The weekly
   numbers digest marks a hand-finished post "(hand-finished)".

**Who can send it.** Rye, and anyone already on `DU_TELEGRAM_SENDER_IDS`
(Rye's partner, if she's on it): she gets a one-line receipt, Rye hears that
it came and gets the card. Nothing about who may use the bot changed. If she
isn't on the list, she sends the video to Rye with the caption `#final 14-2`
and he forwards it to the bot as it is (a Telegram forward keeps its
caption, unless he picks the option that hides captions). Not tested on a
real forward. The drop page doesn't take `#final` yet. Files go through the
bot's usual size check: up to 2 GB in big-file mode, 20 MB without it.

No schema change: `renders`, `packages` and `gates` (kind `fine_cut`) hold
everything, and job kinds are a varchar. No migration.

## Tests

- `tests/unit/zip.test.ts`: Zip64 written past the limit (brought down to
  10 KB in the test) and read back; none under it. Also checked by hand with
  Info-ZIP `unzip -t` and Python's `zipfile`.
- `tests/unit/resolve-timeline.test.ts`: frame math (whole and NTSC rates),
  clips on the cut points end to end, an enhanced window split, relative
  media, fills as named gaps, the looped bed at its gain, markers, FCPXML
  well formed (jsdom's parser) with its spine, connected sound and markers,
  escaping, and the OTIO's tracks in frames.
- `tests/unit/resolve-final.test.ts`: the `#final` caption, piece refs,
  platform words and refusals, the platform default, the card's buttons and
  text, `/resolve` arguments.
- `tests/acceptance/32-resolve-bundle.test.ts`: a piece made end to end on
  the fakes, `/resolve`, the job, the reply, the zip's contents and paths,
  linking again, the button, `new`.
- `tests/acceptance/33-final-return.test.ts`: refusals, the default
  platforms, capture, QC, the package swap, the card, Approve final and the
  post today zip carrying the final, a named platform and Keep Studio cut,
  the partner's receipt, a file that isn't a video.

## Not verified

- A real import in DaVinci Resolve (free or Studio) and in Kdenlive: no
  Resolve here. The FCPXML follows the 1.9 DTD's element order as far as I
  know it, and parses as XML; the OTIO is read by the real library.
- Whether Resolve resolves relative `media-rep` paths on its own, or asks.
  The README tells her to point it at the media folder if it asks.
- Whether Resolve shows FCPXML clip markers and OTIO stack markers as
  timeline markers or clip markers.
- macOS Archive Utility on a Zip64 bundle over 4 GB (Info-ZIP and Python
  read it; Windows Explorer reads Zip64).

## Open questions for Rye

1. **Is your partner on `DU_TELEGRAM_SENDER_IDS`?** If yes, she sends
   `#final` herself. If no, you resend her file; adding her is your call
   and your Railway step.
2. **Framing.** The bundle doesn't carry the Studio's face-tracked reframe;
   she fits or reframes by hand (Resolve Studio has Smart Reframe). Worth
   carrying static crops per segment later?
3. **Default platforms.** A `#final` with no platform goes to every approved
   package of the same shape (all the vertical ones). Answered (Rye,
   2026-11-25): keep it on all the vertical versions. She tailors one by
   adding the platform (`#final 14-2 tiktok`).
4. **Covers.** A final keeps the Studio's cover and captions files. Should a
   final trigger new covers from its own frames?
5. **The Studio's own render as a reference** in the bundle (one more mp4)?
   Left out to keep the zip smaller.
6. **Drop page.** Take `#final` on the drop page too, for files over 2 GB or
   when Telegram is awkward on her laptop?
