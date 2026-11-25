# The land designer: build contract, round 1 (the map foundation)

The wedding rite's design stage grows into a land designer anyone can use: a real picture under the map, a drawn property line, plants placed by the nine food forest layers, and the water, waste, soil and wildlife pieces of a homestead. Round 1 is the foundation. Guilds, the pin lookup, gauges, the shared library and the app shell come in later rounds.

Everything in `docs/plans/vedic-wedding-rite-contract.md` still holds: the copy rules, the look, the test habits, one writer per set of files. Read it first. The short version of the rules:

- Screen copy is Rye's first person, plain and warm. No em or en dashes. American spelling. None of the banned words (`server/wedding/lint.test.ts` and `server/copy.test.ts` enforce them). Never "bride", "groom", "husband", "wife". No money words.
- No health claims and no engineering claims in our own voice. For septic, dams and earthworks we say "something to consider" and "ask a local builder or your council". Never give a legal distance as a fact: say "many places ask for 30 meters or more".
- Everything is vegetarian. No animal is kept for meat, anywhere in copy or data. Hens are for eggs and company, goats for milk and clearing, bees for pollination. Wild native animals are welcomed for the work they do (owls for rodents, bats for mosquitoes, frogs for slugs).
- Tests live in `server/**/*.test.ts` (vitest only picks those up). A `.tsx` file that a test imports starts with `/** @jsxRuntime automatic @jsxImportSource react */`.
- Phones first: every control is at least 44 px, works with one thumb, nothing needs right-click, hover, Shift or Alt. No sideways scroll at 390 px.
- Screens never call `fetch`. They use `useWedding()` from `client/src/components/wedding/store.tsx`.
- Accessibility: axe clean, every control has a name, the map is usable from the keyboard and the List view.

## What the lead already changed (do not edit these files; ask if you need a change)

`shared/wedding/types.ts`, `steps.ts`, `apply.ts`, `geometry.ts`, `stages.ts`, `client/src/components/wedding/store.tsx`, `client/src/components/wedding/picture.ts`.

New in the model:

- `ItemRole` gains `"layer-plant"` (a plant), the places `"well" | "tank" | "greywater" | "blackwater" | "compost" | "habitat" | "building" | "zone"`, and the lines `"creek" | "swale" | "path"`. `LINE_ROLES` and `isLine(role)` name the lines.
- `Layer` is 1 to 9. `LAYERS` gives each layer its `id`, `key`, `name`, `hint`, and a typical `crownM` and `heightM`: 1 Tall tree, 2 Low tree, 3 Shrub, 4 Herb, 5 Ground cover, 6 Root, 7 Vine, 8 Mushroom, 9 Water plant. `layerInfo(layer)` looks one up.
- `Item.layer?: Layer` (required for a `"layer-plant"`; the reducer refuses one without it). `Item.path?: Point[]` (required for a line role; 2 to 60 points; `at` is always its first point; a line has no `row` and no `area`).
- A layer plant is one painted glyph per layer. What it is lives in `label` (and in `plantId` when it came from the library, or `custom.name`). `itemName` and `matureCrown` already fall back to the layer.
- `Land.boundary?: Point[]` (3 to 80 corners, in meters, inside the rectangle). `Land.ecoregion?: string`. `Land.image?: LandImage` with `{ id, pxW, pxH, at, mPerPx, fade, scaled }`: the picture's top left corner sits at `at` meters, and it covers `pxW * mPerPx` by `pxH * mPerPx` meters.
- `Plan.kind?: "wedding" | "land"` and `Plan.name?: string`. Round 1 only stores them.
- `LIMITS.landMaxM` is now 2000. New: `boundaryCorners`, `pathPoints`, `imageBytes`, `imagePx`.
- Steps: `land.set` also takes `boundary` (null clears it), `ecoregion` (null clears it) and `image` (`{ at?, mPerPx?, fade?, scaled? }` to adjust the picture that is there, or null to remove it). `item.update` takes `path` and `layer`; moving a line by `at` moves all of its points. New step `plan.name`.
- `withLandImage(docs, { id, pxW, pxH } | null, ctx)` in `apply.ts` lays a new picture under the map, stretched across the land's width, or removes it.
- `geometry.ts`: `polyArea`, `inPoly`, `pathLength`, `landCorners(land)`, `landArea(land)`, `onTheLand(land, p)`, `areaWords(m2)`.
- `stagesFor(role, kind)`.
- The store: `useWedding().ground` (an address for the picture, or null) and `useWedding().setGround({ blob, w, h })`. `shrinkPicture(file)` in `picture.ts` makes a picked file small and strips what is hidden inside it. `LandMapProps` already lists `ground?: string | null` and `showLabels?: boolean`.

## The HTTP contract for the picture (lane S builds it, the store already calls it)

- `POST /api/w/image?w=<px>&h=<px>`: partners only. The body is the raw picture, `Content-Type: image/jpeg`, `image/png` or `image/webp`, at most `LIMITS.imageBytes`. The header `X-Wedding: <sid>` is required as on every call. `w` and `h` are whole numbers from 16 to `LIMITS.imagePx`. The server checks the first bytes really are that kind of picture, stores it, deletes the picture it replaces, applies `withLandImage`, and answers `{ view }` for this actor. Errors use the usual shape `{ error }`: `not-allowed`, `bad`, `slow-down`, `resting`, `closed`.
- `GET /api/w/image/:id`: any session of this wedding, and only for the id that is `plan.land.image.id` right now. Answers the bytes with their content type, `Cache-Control: private, max-age=31536000, immutable`, `X-Content-Type-Options: nosniff`. Anything else is 404.
- When a step leaves the plan without the picture (`land.set` with `image: null`), the stored picture is deleted.
- `POST /api/w` (create) also takes `kind` (`"wedding" | "land"`) and `name`, and passes them to `newDocs`.

## Lanes

Each lane works only in its own files, adds tests, and leaves `pnpm check` clean and `pnpm vitest run server/wedding` green. Commit on your branch with a clear message. Report what you built, what you could not verify, and anything in another lane's files that needs a change.

- **S, the server.** `server/wedding/{routes,repo,store,limits}.ts` and their tests.
- **P, plants and rules.** `shared/wedding/{plants,land,demo}.ts` and `server/wedding/{plants,land,demo}.test.ts`.
- **M, the map.** `client/src/components/wedding/map/*`, `server/wedding/map.test.ts`, `server/wedding/map.fixture.ts`, the `wr-map` rules in `client/src/styles/wedding.css`.
- **E, the editor.** `client/src/components/wedding/plan/*` and `server/wedding/plan.test.ts`.
