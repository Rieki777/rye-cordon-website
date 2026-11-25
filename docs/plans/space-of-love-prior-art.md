# Space of Love: what already exists, and what we take from it

Two scans on 2026-11-25 (the web, then GitHub in depth with shallow clones). The four repositories at the top were re-checked through the GitHub API the same day. Everything else is as the scan reported it; "not verified" marks what nobody opened.

## Verdict

Nothing alive does the whole of what Rye asked for. No project found combines a phone-first household tool, guilds, growth over the years, a harvest year tied to the map, wild neighbors with the homes they need, and a shared library of designs. Two young AGPL projects overlap with parts of it and are worth reading closely, and one has guild data we can use.

## Closest relatives

| Project | License | State | What it has | What we take |
| --- | --- | --- | --- | --- |
| Semisto Terranova, github.com/semisto-org/designer | AGPL-3.0 | Alive (pushed 2026-11-25) | Map your land, then design a forest garden. Relief, contours, keyline, sun and shade, strata, years 1, 5, 15 and 30. Rails, PostGIS, React, MapLibre. | Read `app/frontend/relief/sun.ts`, `shade.ts`, `contourTrace.ts`, `app/frontend/map/water/keyline.ts`, `app/services/relief/keypoints.rb`, and its design guides (water before plants). Same license as ours, so code can be adapted with credit. Its plant data has no stated license: ask before importing. |
| Maumbile, github.com/PhilippRamjoue/maumbile_permaculture_planner | AGPL-3.0 | Alive (pushed 2026-11-02) | A georeferenced aerial base, zones, sectors and elements, contours and slope, PDF and GeoJSON export. FastAPI, PostGIS, React, MapLibre. | Its `docs/DATA_SOURCES.md`: a table of every imagery and elevation source with its license and credit. Write ours before choosing an imagery provider. |
| Pflanzengilde, github.com/leks2205/pflanzengilde | AGPL-3.0 code, CC BY-SA 4.0 data | Alive (pushed 2026-11-08) | Plant guilds with an evidence tier and a citation on every claim, plus engines for spacing, role coverage, seasonal gaps, pests and antagonists. React, TypeScript, no backend. | The guild data (`src/data/guildPlants.ts`, `starTrees.ts`) with credit, and the idea of an evidence tier on every companion claim. Read `src/core/` before writing our guild rules. |
| PermaplanT, github.com/ElektraInitiative/PermaplanT | BSD-3-Clause | Archived April 2024 | The nearest in ambition. A base image with scale and rotation and a two-point scale tool, plant relations (companion, neutral, antagonist), plantings with add and remove dates behind a timeline. | Its lesson: it planned 20 map layers and built 3, on a heavy stack, with scraped plant data. Ship fewer things whole, and keep the data clean. Its `plant_detail` schema (about 50 columns, including what a plant shelters and feeds) is a good checklist. |

## Also seen

- Growstuff (AGPL, alive): crowd crop and harvest records. Its data license is not verified.
- OpenFarm (MIT, archived April 2025): growing guides. A crowd-written crop database needs living stewardship.
- farmOS and Permaristics (GPL-2.0 only): ideas only, the license does not combine with AGPL-3.0.
- Open Garden Planner (GPL-3.0, alive, a desktop app): precise units and snapping.
- RegenWorks (MIT, alive): agroforestry layout and stakeout math. Not verified in depth.
- topo-drain-plugin (MIT, a QGIS plugin): valleys and keylines from elevation, to port from.
- frostline (MIT): hardiness zones for the United States.
- SunCalc (BSD-2): the sun position formulas everyone uses.
- No license at all, so ideas only: jwnigel/permaculture (scraped data), begedin/permaplanner (guild boundaries drawn as shapes on the map), pickles976/GardenPlanner, krisvanlog/garden-planner (photo journal on a plan), keyline-studio, the Companion Planting Ontology.
- Permapeople's own planner: Rye looked at it and found little to learn. We use their plant database only.

## Open data, with the terms we checked

- Permapeople API: CC BY-SA 4.0, credit and a link back, free for non-commercial projects. Connected (lane D).
- Pflanzengilde guild data: CC BY-SA 4.0.
- RESOLVE Ecoregions 2017: CC BY 4.0, about 150 MB of shapes. Koppen-Geiger maps (Beck et al.): CC BY 4.0.
- Open-Meteo: CC BY 4.0, free for non-commercial use, no key. GBIF and iNaturalist: no key, license per record.
- Elevation without a key: OpenTopoData (SRTM 30 m, 1 call a second, 1,000 a day) and AWS Terrain Tiles. Coarse for a homestead, so contours are marked approximate.
- Not open: Plants For A Future (copyrighted, no download). One Earth bioregions are CC BY-NC through a form.
- Nobody has an open dataset that links wild animals to homes people can build. We would be first.

## Traps to stay out of

- A repository with no license is all rights reserved, however useful it looks.
- Scraped plant data (PermaplanT's scraper output, jwnigel's database) carries its sources' terms. Do not import it.
- Share-alike data stays share-alike: keep the source and license on every record, and publish what we derive from it under the same terms.
- Aerial imagery providers limit storing and printing their pictures. A person's own uploaded picture has none of that.
