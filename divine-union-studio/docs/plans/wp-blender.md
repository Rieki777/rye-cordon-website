# WP: the Blender station (procedural 3D inserts)

*2026-11-24. Branch `claude/wp-blender`, cut from
`claude/divine-union-starter-kit-xc4lb4`. Rye said yes to a "Blender
station". Starting point: `modal/blender_test/` (Blender 4.5.16 on a Modal
L40S, 240 frames at 2160x3840 for about $2.63).*

A short text brief becomes a short procedural 3D clip, rendered headless by
Blender on a Modal GPU. It makes the inserts and fills live footage can't
give: sacred-geometry inserts, a glowing "11,111" counter, halos, and hero
shots of a lane's *fictional* products (a jar of "THE MOST DIVINE YOGURT™"
on ivory velvet in golden light). Live spine, AI fills: on-screen talking is
always live, so this station makes inserts only, never a presenter.

Code: `stations/19-blender/`, jobs in `app/blender-jobs.ts`, the Modal app
`modal/blender_render.py` with its scene kit in `modal/blender_kit/`, the
prompt `prompts/blender-scene.md`. Setup: `docs/setup/blender-station.md`.

## The flow

1. `/blender du <brief>` (`du`, `#du`, `civics`; `4k` for 2160x3840, `8s` for
   a length from 4 to 10 s, `for 14-2 f1` to aim it at a piece's fill). When
   a preview and the clip asked for can't fit under the cap, it is refused
   here, in one line, before anything is paid for. Otherwise a take is saved
   (`app_state` `blender:<take>`) and a `blender_scene` job queued (worker).
2. **The scene spec.** One capped Claude run (`BLENDER_MODEL`, default
   `STORY_BRAIN_MODEL`; 3 turns, $0.25) reads only the take's lane: its
   palette from `brand.json` and, in Divine Union, `kayfabe.md`. It returns
   a `scene/1` JSON spec (`stations/19-blender/spec.ts`) and nothing else:
   title, seconds, room, candles, a lighting preset, a camera preset, and 1
   to 16 elements from a fixed vocabulary (glow, ring, halo, flower of life,
   motes, shape, pedestal, product, text, counter, light), each with typed,
   bounded fields. **No model-written code runs anywhere.**
3. **Checks before anything is paid for.** zod (strict objects, every number
   bounded, colors as palette names or `#RRGGBB`), then the lane's palette,
   counters that start below their value, and the words (`texts.ts`). Every
   drawn string (text, labels, counters) is read straight from the JSON: in
   Divine Union, `lintPackageFields` (no word that names the joke, no
   "#satire", nothing of Rye, nothing that sells or links) with its flags
   (a price under the floor, a health or money claim) as refusals. A viewer
   can read the words in any order, so a Divine Union scene draws at most 3
   strings (texts, labels and counters together) and every order of them is
   linted, with and without spaces, plus the order they sit in on screen
   (top to bottom, left to right): "IRE" + "SAT" and "4.99" beside "NOW
   ONLY $" are caught. Any currency word counts as "$" for the price check
   ("4.99 BUCK", "500 RUPEES"). In every lane: no real brand, no string of
   only symbols or a currency sign, and no counter in a scene with a
   currency sign or word. The spec is also held to an object budget (2,000,
   counted the same way on both sides; the kit refuses past 3,000), and
   `/blender` takes whole seconds only, so nothing Claude was paid for is
   refused at Modal. A failed check gets one redraft with the reason; a
   second is a one-line refusal.
4. **The preview still**: one frame at 540x960, 24 samples, on the `blender`
   route (`providers.gpu.run`, app `blender-render`, fn `still`). The card is
   the still with the take's length, size, the clip's estimate, what the take
   has spent against its cap, the words it draws, and three buttons: **Render
   it**, **Redo**, **Drop**. A scene Blender refuses (`scene error: ...`) is
   redrafted once with the error. A spec Modal refuses at submit (`spec
   refused`, a 400) means the two checks disagree: it fails the take, costs
   nothing, and is never redrafted.
5. **Render it** checks the cap again and queues `blender_render`: the clip
   at 1080x1920 (or 2160x3840), 24 fps, 96 samples, in chunks across GPU
   containers (`starmap`), joined by ffmpeg. The MP4 is copied to
   `blender/<lane>/<take>/clip-v<n>-<size>.mp4` (no lifecycle rule) and sent
   to Telegram (a 7-day link when it is too big to send). **Redo** writes a
   new version (at most 5); **Drop** ends it. Buttons carry the version, so an
   older card can't act on a newer one. A take left `writing` or `rendering`
   with no live job (a crash) can still be redone or dropped; a preview job
   reads the take again before each paid step and before the card, so a Drop
   mid-write stops it.

## Safety in the container

The first version ran a short model-written Python body behind deny-lists in
TypeScript and Python. Review found a generator-frame walk
(`gi_frame.f_back.f_globals`) that passed both and reached the runner's
globals, so deny-lists were dropped for data. Nothing the model writes is
ever run: the job carries the spec as JSON. The
container checks it at submit and again inside Blender against
`modal/blender_kit/scene.schema.json` (`spec.py`, a small JSON Schema check
for exactly the keywords the export uses; `pnpm blender:schema` writes the
schema from the zod spec, and a unit test fails when they differ). Then
`build.py` maps each element's kind to a kit function (`kit.py`) with the
element's fields as its arguments: no `exec`, no `eval`. After the build the
runner clears any animation on the scene and world, then sets render
settings, frame range, size and output path itself.

`still` and `chunk` mount no secrets, run with `block_network=True` and
`restrict_modal_access=True`, take one input per container
(`single_use_containers`, which replaces `max_inputs=1` in Modal 1.6), work
in a fresh temp folder they delete, and run Blender as an unprivileged
`studio` user (the kit and fonts are root's, so read-only to it; a missing
user is an error, never a fall back to root). Every
Blender run has a subprocess deadline from the call's `max_usd`, which stops
C-level work too.

Lane walls: a run gets its lane's palette and font name as data. No lane
files are mounted; the fonts are the shared OFL files in `assets/fonts/`.

## Cost

`stations/19-blender/cost.ts`: frames x seconds per frame x samples/96, plus
30 s per container, at the L40S container rate ($0.00063 a second: GPU, 4
cores, 16 GiB at Modal's list price). Measured on the test scene: about 17 s
a frame at 2160x3840; 1080x1920 is reckoned at a quarter of that (the
smoke scene measured about 2 s a frame there, so this errs high). A 6 s clip
at 1080x1920 is about $0.44; 10 s at 4K about $2.80.

- **The cap holds the take.** `BLENDER_JOB_CAP_USD` (default $3) covers
  everything a take spends across its versions: every scene run, still and
  clip. Every paid call carries the take's id as its ledger subject, and
  `subjectSpendUsd` sums them (settled at actuals, open ones at their
  reservation). A preview step is reckoned at two scene runs at their $0.25
  budget caps plus the still. The next step is refused in one line when the
  take's spend plus its estimate would pass the cap: at `/blender`, at each
  preview and redraft, at Redo, at Render it and in the render job.
- **The hard stop.** A call's `max_usd` is its estimate times 1.5 (at least
  90 s), but never more than what's left of the take's cap, so the take can't
  pass it however long Blender runs; when what's left is under the estimate,
  the call is refused. Modal's deadlines come from it (a clip's chunks share
  it by their part of the estimate), the ledger reserves it, and a failed
  call that reports nothing (a lost container) settles at it.
- **What was really used.** `still`, `chunk` and `clip` never raise: a
  failure comes back with the GPU seconds it spent (a chunk Modal lost
  counted at its deadline), and the result endpoint passes them on, so a
  failed call settles at those seconds (`Failed.units`, priced by the layer).
  A success settles at `x-gpu-seconds`.
- **Timeouts.** The route waits 75 minutes, longer than `clip`'s own
  60-minute timeout, and a timed-out call is cancelled through `/cancel`.

The scene's Claude runs are in the ledger and `agent_runs` like every run.
`/costs` shows all of it. No new table.

## Fills

A take made with `for 14-2 f1` is checked against the piece (same lane, a
fill that exists) and, once rendered, saved as that fill's candidate
(`app_state` `blender_fill:<piece>:f1`). Nothing reads it yet: in M1 every
fill is a placeholder the renderer skips (`fill_not_rendered`). Follow-up:
the M2 fill step, or the Resolve bundle's fill track, picks it up.

## Verified, and not

Run on Modal on 2026-11-24 with `modal run` (not deployed), after the spec
rework: the smoke still built from `samples/smoke.json` (270x480, 8 samples,
OptiX, as the unprivileged user, about 13 s, under 1 cent), a two-chunk
clip through `clip()` (about 3 cents), three full-size 1080x1920 frames at 96
samples (about 2 s a frame after the first, about 1 cent), and the tour spec,
which uses every element kind. `block_network=True` doesn't stop Modal
handing the functions their inputs. `spec.py` and zod agree on the two
samples and 38 wrong shapes (`tests/integration/blender-spec.test.ts`).

Not verified: the deployed web endpoint (`/submit`, `/result`, `/cancel`) and
the Studio calling it through the adapter; whether cancelling `clip` stops
chunks already started (their deadlines bound them either way); a full-size
clip's real cost against the estimate (the reported seconds are measured in
each container plus 10 s, so Modal's bill may run a little higher); a real
Claude run writing a spec from the prompt (structured output with this
schema); Telegram's `sendPhoto` with the real bot.

## Not in this package

- A gate kind for the card. Its buttons queue jobs (idempotent) and don't
  decide anything about a published piece, and a new `gates.kind` value is a
  migration another package could collide with. Follow-up if Rye wants Redo
  notes to teach a lesson.
- A Redo note (Redo writes a fresh take of the same brief).
- A shadow trial plugin for the station.
