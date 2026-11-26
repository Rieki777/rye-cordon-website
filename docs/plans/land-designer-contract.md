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
- `GET /api/w/image/:id`: any session of this wedding, and only for the id that is `plan.land.image.id` right now. Answers the bytes with their content type, `Cache-Control: private, no-cache` with an ETag (a revalidation costs a 304; a removed picture answers 404 on the next look), `X-Content-Type-Options: nosniff`. Anything else is 404.
- When a step leaves the plan without the picture (`land.set` with `image: null`), the stored picture is deleted.
- `POST /api/w` (create) also takes `kind` (`"wedding" | "land"`) and `name`, and passes them to `newDocs`.

## Lanes

Each lane works only in its own files, adds tests, and leaves `pnpm check` clean and `pnpm vitest run server/wedding` green. Commit on your branch with a clear message. Report what you built, what you could not verify, and anything in another lane's files that needs a change.

- **S, the server.** `server/wedding/{routes,repo,store,limits}.ts` and their tests.
- **P, plants and rules.** `shared/wedding/{plants,land,demo}.ts` and `server/wedding/{plants,land,demo}.test.ts`.
- **M, the map.** `client/src/components/wedding/map/*`, `server/wedding/map.test.ts`, `server/wedding/map.fixture.ts`, the `wr-map` rules in `client/src/styles/wedding.css`.
- **E, the editor.** `client/src/components/wedding/plan/*` and `server/wedding/plan.test.ts`.

# Round 2: Space of Love, the app

Rye named it: **Space of Love**. It gets its own tab and its own home at `/space`, apart from /games. Three ways in:

1. **Planning a wedding.** The whole rite, as it is today.
2. **Already together, marrying a land.** The same rite for a couple who chose each other long ago. `plan.couple.together` is true.
3. **Designing a homestead, even alone.** The map on its own. `plan.kind` is "land".

The marriage this app holds is two people, the land, all the life they tend there, and God, however they see God.

What the lead changed for round 2 (same rule: do not edit these files):

- `coupleFull(plan)` now reads "Sarah and John, Space of Love design". `who(plan, seat).full` is the name, or the word when no name was given. God and Goddess stand only where we would otherwise say he or she (the spoken lines, "the Goddess" when there is no name). `designTitle(plan)` gives a land design its own name, or the couple's heading.
- `Vows`, `VOW_PARTS` ("you", "land", "life", "god") and `seats[seat].vows`. The step `couple.set` takes `vows` for the partner's own seat only. Guests, households and elders never receive them.
- A new stage `"words"`, titled "Our words", for partners, between the festivities and the eve. `STAGE_COPY.words` has its title and lead.
- Create takes `together`. `stagesFor(role, kind)` gives a land design only: The land, The design, Other eyes, Print, Settings.

Round 2 lanes:

- **L, the app shell.** `client/src/pages/wedding/{Space,Door,New,Enter}.tsx`, `client/src/components/wedding/journey/*`, `client/src/components/wedding/GamesCard.tsx`, the nav list in `client/src/components/Layout.tsx`, the routes in `client/src/App.tsx`, `shared/pageMeta.ts`, `client/public/sitemap.xml`, `shared/wedding/copy.ts`, and `server/wedding/journey.test.ts`, `server/wedding/copy.test.ts`, `server/http.test.ts`.
- **W, Our words and print.** `client/src/components/wedding/words/*`, `client/src/components/wedding/day/*`, `client/src/styles/wedding-print.css`, `shared/wedding/canon.ts` (add only), a new `shared/wedding/wordsCopy.ts`, and `server/wedding/words.test.ts`, `server/wedding/day.test.ts`.

# Round 3: the designer's mind

What the lead added (do not edit these files): `PlaceFacts` and `Land.facts` in types.ts; `withPlaceFacts(docs, facts | null, { climate?, replace? }, ctx)` in apply.ts; `useWedding().findPlace({ lat, lon } | null)` in the store, which calls `POST /api/w/place`.

The HTTP contract for a place (lane G builds it):

- `POST /api/w/place` with `{ lat, lon }` (numbers; partners only): the server rounds both to one decimal before anything else, looks the place up in the open data, applies `withPlaceFacts`, and answers `{ view }`. With `{ forget: true }` it removes the facts. When the open data cannot be reached it answers the usual error shape with `offline`, and changes nothing. A new limiter bucket `place`: 20 an hour per design. The exact pin is never stored and never logged.

Round 3 lanes:

- **G, the place.** `server/wedding/place.ts` (new), `shared/wedding/place.ts` (new, pure), the registration of its route in `server/wedding/routes.ts` and one bucket in `limits.ts`, a data file under `server/wedding/data/`, `client/src/components/wedding/journey/PlaceStage.tsx`, `DATA-LICENSES.md`, and tests `server/wedding/place.test.ts`, `journey.test.ts`.
- **H, guilds and wholeness.** `shared/wedding/guilds.ts` and `shared/wedding/wholeness.ts` (new, pure), `client/src/components/wedding/plan/*`, and tests `server/wedding/guilds.test.ts`, `wholeness.test.ts`, `plan.test.ts`.

# Round 5: what the books still ask for

The checked list is `docs/plans/space-of-love-canon-gaps.md` (37 items, numbered). Read it first.

What the lead added (do not edit these files): `Kin` and `After.kin` with steps `kin.add` and `kin.remove` (partners only; nobody else receives the list); `Settings.forWhom` through `settings.set`; `Place.visits` and `Place.knewOn` with steps `place.visit`, `place.unvisit` and `knewOn` on `place.update`; two new optional teachings, `"first-night"` and `"remembrance"`, in `AddonId` and `addon.set`, with their canon panels already written in `canon.ts`; `Plan.plantingDay` with the step `plan.plantingDay`, and `stagesFor(role, kind, plantingDay)`: a land design that has called a planting day also has Who we ask, Your invitation, The circle, The planting day and The living map.

Rules for everything from the books: tell it as the books' teaching, in close paraphrase with book and chapter, never as our own claim; no health claims; nothing on the list's "Left out on purpose" section; items marked Care are optional things to consider, off until a person turns them on, and private to the partners.

Round 5 lanes:

- **C1, the year and the days.** `client/src/components/wedding/ring/*`, `shared/wedding/copy.ts`, `shared/wedding/canon.ts` (add only), a new `shared/wedding/year.ts`, and tests `server/wedding/ring.test.ts`, `copy.test.ts`, `year.test.ts`.
- **C2, the circle for everyone.** `client/src/components/wedding/circle/*`, `client/src/components/wedding/day/*`, `client/src/styles/wedding-print.css`, a new `shared/wedding/dayWords.ts`, and tests `server/wedding/circle.test.ts`, `day.test.ts`.

# Round 4: the commons

Rye's rule: everything is private until its people choose to share it, and there is one shared library across all designs so everyone learns from everyone.

What the lead added (do not edit these files): `Shared` and `Plan.shared` in types.ts; `withShared(docs, shared | null, ctx)` in apply.ts.

What is public when a design is shared is a separate copy, made at that moment: the land's shape and size, the items (role, plant, label, place, layer, lines, areas), the climate, hardiness zone and ecoregion name, the title, the few words and the chosen signature. Never public: names of the couple unless typed as the signature, the circle, claims, households, the day, the journal, Our words, kin, reflections, optional teachings, emails, any link or key, notes and suggestions, the place's pin (even rounded), the places they visited, and the ground picture unless they tick it. Labels and words are passed through the same cleaning as everywhere (no links, length caps).

Lanes:

- **N, wild neighbors.** In flight.
- **P, the commons.** `shared/wedding/commons.ts` (new, pure: what goes into a public copy), `server/wedding/commons.ts` (new), one registration line in `server/wedding/routes.ts` and in `server/_core/index.ts`, buckets in `server/wedding/limits.ts`, `client/src/pages/wedding/{Library,SharedDesign}.tsx` (new), the routes for them in `client/src/App.tsx`, `shared/pageMeta.ts`, `client/public/sitemap.xml`, the share card in `client/src/components/wedding/journey/SettingsStage.tsx`, a link from `client/src/pages/wedding/Space.tsx`, and tests `server/wedding/commons.test.ts`, `server/http.test.ts`, `server/wedding/journey.test.ts`.

## Round 5, second half: living with it

What the lead added: `Journal.photo` and `journal.add { photo }` (the reducer caps photos at `LIMITS.photos` per design); `useWedding().addPhoto({ blob, w, h })` which calls `POST /api/w/photo?w=&h=` and resolves `{ id, w, h }`, and `useWedding().photoUrl(id)` which fetches `GET /api/w/photo/<id>`.

The HTTP contract for a photo (lane Ph builds it): `POST /api/w/photo?w=&h=` takes a raw JPEG, PNG or WebP of at most `LIMITS.photoBytes` from a partner, a household or a guest of the design (never an elder), checks the first bytes, stores it at `weddings/<wid>/photo-<id>`, and answers `{ id }`. `GET /api/w/photo/:id` answers the bytes to any session of the design when a journal note the caller is allowed to see carries that id, and to the one who sent it for ten minutes after sending; anything else is 404. A photo whose note is removed, or that is not attached to a note within an hour, is deleted. Limiter `photo`: 30 an hour per person.

- **Ph, photos, tree pages and the keepsake book.** `server/wedding/photos.ts` (new), one registration line in `server/wedding/routes.ts`, a bucket in `limits.ts`, `client/src/components/wedding/ring/*`, `client/src/components/wedding/day/Keepsake*.tsx` (new) with its print rules in `client/src/styles/wedding-print.css`, the print stage's part list in `client/src/components/wedding/day/PrintStage.tsx`, and tests `server/wedding/photos.test.ts`, `ring.test.ts`, `day.test.ts`.
- **V, the land comes first.** `client/src/components/wedding/journey/{PlaceStage,StoryStage,newBody}.tsx/.ts`, `client/src/pages/wedding/New.tsx`, a new `shared/wedding/starters.ts`, and tests `server/wedding/journey.test.ts`, `starters.test.ts`.

# Round 6: food that grows like a forest

Rye, on seeing the painted garden drawn as straight beds: a garden can be "straight line annuals", or a "mixed polyculture" where annuals are mixed in with perennials, "a blended mix of 30-40 different annual and perennial plants that all create a guild", or "the annual+forest guild", where in the first 3 to 7 years of a food forest, before the trees take most of the sun, annuals are mixed in, "and that would look more like a young forest in the design". And the rule for the whole tool: "we'd bias and default towards food forestry (where our food systems look more like super diverse and healthy forests, meadows, savannahs and more rather than row cropped monocultures)".

What the lead added (do not edit these files): `GardenStyle` ("polyculture", "young-forest", "rows"), `DEFAULT_GARDEN_STYLE` ("polyculture"), `gardenStyle(item)`, `Item.style` and `Item.mix` (up to 40 library plant ids) in types.ts, steps.ts and apply.ts.

Lanes:

- **Q, the plants and the mixes.** `shared/wedding/plants.ts`, `shared/wedding/land.ts`, `shared/wedding/guilds.ts`, `shared/wedding/wholeness.ts`, `shared/wedding/starters.ts`, a new `shared/wedding/polyculture.ts`, and tests `server/wedding/{plants,land,guilds,wholeness,starters,polyculture}.test.ts`.
- **Art, garden styles.** `client/src/components/wedding/map/*` and `client/public/images/space/*`.
- **R, the garden in the editor** (after lane K lands). `client/src/components/wedding/plan/*`.

# Round 7: the lie of the land, the sun, the wind, and what was still open

What the lead added (do not edit these files): `PlaceFacts.slopePct` and `PlaceFacts.slopeFaces`; `Item.windows` (compass sides of a house or building with windows that open).

- **T, terrain, sun, wind and scent.** `server/wedding/place.ts`, `shared/wedding/place.ts`, new `shared/wedding/{sun,scent,keyline}.ts`, `shared/wedding/land.ts` (notes only), `client/src/components/wedding/journey/PlaceStage.tsx`, `DATA-LICENSES.md`, and tests `server/wedding/{place,sun,scent,keyline,land,journey}.test.ts`.
- **U, the last of the books' list.** `client/src/components/wedding/ring/*`, `client/src/components/wedding/journey/{SettingsStage,StoryStage}.tsx`, `shared/wedding/copy.ts`, `shared/wedding/canon.ts` (add only), `server/wedding/commons.ts`, and tests `server/wedding/{ring,copy,journey,commons}.test.ts`.

# Round 8: curvy thinking

Rye: "as a default just to get out of straight squares for the land shape and straight lines thinking let's do the Homestead more oblong and irregularly shaped... once they upload and do their own lines, then they can decide what it looks like and make the lines editable... let's get rid of the square default and that goes with all of our elements too, and then we want more organic circular oblong shapes rather than straight lines that we don't find in the wild. Time for more curvy thinking."

What the lead added (do not edit these files): `Land.boundarySoft` (a dreamed, flowing line as against a traced one with true corners; any `land.set` with a `boundary` clears it unless `boundarySoft: true` is sent with it); `organicBoundary(widthM, depthM, seed)` and `softPath(corners)` in geometry.ts.

The rule: a new design begins on an irregular, oblong, softly curved piece of land, about a hectare, never a square. Everything on it leans organic: areas are rounded and uneven, rows and fences follow the land's edge, paths and water wander. Straight and exact comes back the moment a person asks for it: a traced property line keeps its true corners, and a building can be square.

- **O, the organic land.** `shared/wedding/land.ts`, `shared/wedding/starters.ts`, `shared/wedding/demo.ts`, and tests `server/wedding/{land,starters,demo}.test.ts`.
