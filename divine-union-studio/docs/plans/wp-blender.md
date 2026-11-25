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
   a length from 4 to 10 s, `for 14-2 f1` to aim it at a piece's fill). A
   length or size that can't fit under the cap is refused here, in one line,
   before anything is paid for. Otherwise a take is saved (`app_state`
   `blender:<take>`) and a `blender_scene` job queued (worker).
2. **The scene.** One capped Claude run (`BLENDER_MODEL`, default
   `STORY_BRAIN_MODEL`; 3 turns, $0.40) reads only the take's lane: its
   palette from `brand.json` and, in Divine Union, `kayfabe.md`. It returns
   `{title, seconds, texts, body}`: `body` is a short Python function body
   that calls the scene kit, never free-form Blender code.
3. **Checks before anything runs** (`stations/19-blender/validate.ts`): only
   `bpy`, `math`, `mathutils` and `kit` may be imported, no alias; no `os`,
   `sys`, `subprocess`, `socket`, `open`, `exec`, `eval`, `compile`,
   `__import__`, `getattr` and the like, no dunder, no f-string, no
   decorator, no `while`, `class`, `with`, `try`, `global`; non-ASCII only
   inside strings; `kit.` only for kit functions; `bpy.` only down a short
   allowlist (`bpy.data.materials`, `bpy.ops.mesh.primitive_*_add`, ...); no
   word for files, paths, drivers, handlers, scripts, texts, render settings
   or preferences anywhere. Then every string in the body goes through the
   lane's text lint (`texts.ts`): in Divine Union, `lintPackageFields` (no
   word that names the joke, no "#satire", nothing of Rye, nothing that
   sells or links), no price under the floor (`plausiblePrice`), no health or
   money claim; in every lane, a short list of real brands. A failed check
   gets one redraft with the reason; a second failure is a one-line refusal.
4. **The preview still**: one frame at 540x960, 24 samples, on the `blender`
   route (`providers.gpu.run`, app `blender-render`, fn `still`), so the
   ledger reserves and settles it like every paid call. The card is the still
   with the take's length, size, estimate, the words it draws, and three
   buttons: **Render it**, **Redo**, **Drop**. A scene that fails in Blender
   (`scene error: ...`) is redrafted once with the error.
5. **Render it** checks the cap again and queues `blender_render`: the clip
   at 1080x1920 (or 2160x3840), 24 fps, 96 samples, in chunks across GPU
   containers (`starmap`), joined by ffmpeg. The MP4 is copied to
   `blender/<lane>/<take>/clip-v<n>-<size>.mp4` (no lifecycle rule) and sent
   to Telegram (a 7-day link when it is too big to send). **Redo** writes a
   new take (at most 5); **Drop** ends it.

## Safety in the container

The Modal app checks the body again with Python's own `ast`
(`modal/blender_kit/guard.py`, the same rules) before Blender starts, and the
runner (`run_scene.py`) runs it with a short builtins list and an import hook
that knows only the four modules. The GPU functions mount no secrets and run
with `block_network=True`. The kit draws only words the Studio linted:
`kit.text`, `kit.counter` and `kit.product` refuse any string that isn't in
the job's `texts`, so a string built at run time can't slip past the lint. A
counter is digits and commas only, so it never counts up through a price.
Render settings, frame range, size and output path are set by the runner
after the body runs; the body can't name them. The scene build has 60 s.
Every Blender run has a wall-clock limit from the cap, so the worst case is
bounded however the scene behaves.

Lane walls: a run gets its lane's palette and font name as data. No lane
files are mounted; the fonts are the shared OFL files in `assets/fonts/`.

## Cost

`stations/19-blender/cost.ts`: frames x seconds per frame x samples/96, plus
30 s per container, at the L40S container rate ($0.00063 a second: GPU, 4
cores, 16 GiB at Modal's list price). Measured on the test scene: about 17 s
a frame at 2160x3840; 1080x1920 is a quarter of that. A 6 s clip at
1080x1920 is about $0.50; 10 s at 4K about $2.80. A job over
`BLENDER_JOB_CAP_USD` (default $3) is refused in one line. The hard stop on
Modal is 1.25 times the cap. Spend goes where every paid call's goes: the
`blender` route reserves the estimate in `spend_ledger` and settles at the
GPU seconds Modal reports (`x-gpu-seconds`); the scene's Claude run is in the
ledger and `agent_runs`. `/costs` shows both. No new table.

## Fills

A take made with `for 14-2 f1` is checked against the piece (same lane, a
fill that exists) and, once rendered, saved as that fill's candidate
(`app_state` `blender_fill:<piece>:f1`). Nothing reads it yet: in M1 every
fill is a placeholder the renderer skips (`fill_not_rendered`). Follow-up:
the M2 fill step, or the Resolve bundle's fill track, picks it up.

## Verified, and not

Run on Modal on 2026-11-24 with `modal run` (not deployed): the smoke still
(270x480, 8 samples, OptiX, 38 objects, mean brightness 0.14, about 13
container seconds, under 1 cent), a two-chunk clip through `clip()` with
`starmap` and the ffmpeg join (about 2 cents), and a tour scene that calls
every kit function. `block_network=True` on the GPU functions doesn't stop
Modal handing them inputs and taking their results. `guard.py` and
`validate.ts` refuse the same 70 bodies (`tests/integration/blender-guard.test.ts`).

Not verified: the deployed web endpoint (`/submit`, `/result`) and the
Studio calling it through the adapter; a full-size clip's real cost against
the estimate (the reported seconds are measured inside each container plus
10 s, so Modal's bill may run a little higher); a real Claude run writing a
scene from the prompt; Telegram's `sendPhoto` with the real bot.

## Not in this package

- A gate kind for the card. Its buttons queue jobs (idempotent) and don't
  decide anything about a published piece, and a new `gates.kind` value is a
  migration another package could collide with. Follow-up if Rye wants Redo
  notes to teach a lesson.
- A Redo note (Redo writes a fresh take of the same brief).
- A shadow trial plugin for the station.
