# Where the build stands

*Replaced 2026-12-05. The long handoff from 2026-10-01 is in
`docs/archive/2026-10-01-handoff.md`; it describes v1 and v2 and is out of
date past them.*

Where the Studio stands lives in two places that stay current:

1. **The Studio Map** (https://claude.ai/artifact/HgRHfSakX8tz9m4bGK8esJ,
   source `docs/studio-map.html`). Its database holds what's waiting on Rye
   (`waiting`, which he ticks off on the page) and the build tracker
   (`builds`). Read both with the ArtifactData tool at the start of a
   session. In Telegram, `/map` gives the link and live counts from the
   Studio's own database.
2. **`git log`** on `claude/divine-union-starter-kit-xc4lb4`: what landed,
   when, and why. Each work package's plan is in `docs/plans/`.

## Starting a session

1. `CLAUDE.md` (the rules), then the map, then `git log --oneline -30`.
2. Check the tree is green from `divine-union-studio/`: `pnpm install
   --frozen-lockfile`, `pnpm typecheck`, `pnpm test`.
3. Live state: `/map` and `/check` in Telegram, or the Railway logs.

## Ending a session

- Update the map's rows in the same session the work lands (CLAUDE.md,
  Human handoff).
- If a command changed, edit `shared/command-list.ts`, run
  `pnpm map:commands`, and republish the map. The bot's `/help all` reads
  the same list.
- End the summary with the YOU / CLAUDE CODE / WAITING ON YOU table.
