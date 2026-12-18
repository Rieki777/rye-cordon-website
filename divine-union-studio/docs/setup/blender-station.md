# Setup: the Blender station

*2026-11-24. What Rye does once so `/blender` works. The station:
`docs/plans/wp-blender.md`.*

## 1. Modal's keys (already set, check)

`/blender` needs all five Modal variables on the Studio's Railway service
(every service that runs the api or worker role, if the roles are split):

- `MODAL_TOKEN_ID`, `MODAL_TOKEN_SECRET`: the deploy token
- `MODAL_WORKSPACE`, `MODAL_PROXY_TOKEN_ID`, `MODAL_PROXY_TOKEN_SECRET`: the
  endpoint's workspace and proxy auth

These are the same ones the voice rescue (tier D) uses, and
`scripts/set-modal-keys.ps1` puts all of them in Railway. The setup
shortlist says the Modal keys are set and checked. Without the last three,
`/blender` answers with what to set and does nothing.

## 2. Deploy the Modal app, once

From `divine-union-studio/`, with the deploy token in the environment:

```
pnpm modal:deploy:blender
```

On Windows, where the `modal` CLI comes through uv:

```
uvx --python 3.12 --from modal modal deploy modal/blender_render.py
```

This makes the `blender-render` app at
`https://<workspace>--blender-render.modal.run`. Deploy again whenever
`modal/blender_render.py` or `modal/blender_kit/` changes. The first deploy
builds the image (Blender 4.5.16, about a minute or two of Modal CPU time).

## 3. Optional settings

- `BLENDER_JOB_CAP_USD`: the most one take may cost in all: every scene
  draft, preview still and clip across its Redos, estimated before each step.
  A preview is reckoned at about $0.53 (two scene runs at their $0.25 budget
  caps and the still), and no call may spend past what's left. Default 3
  fits one preview and an 8 s clip at 4K; at 1080x1920 it fits a few Redos
  and a 10 s clip. The step that would go over is refused in one line.
- `BLENDER_MODEL`: the model that writes scenes. Default `STORY_BRAIN_MODEL`.

## 4. Try it

```
/blender du a jar of THE MOST DIVINE YOGURT on ivory velvet in golden light
```

A preview still comes in a minute or two (about 3 cents), with Render it,
Redo and Drop. Render it makes a 6 s clip at 1080x1920 for about 45 cents.
`4k` makes 2160x3840; `8s` sets the length (4 to 10 s).
