# Where the Space of Love library comes from

Every record in the shared library carries its source and its license. This file lists the sources.

| Source | What we use | License | Credit |
| --- | --- | --- | --- |
| Our own records | The plant library in `shared/wedding/plants.ts`, written from mainstream horticultural figures | CC BY-SA 4.0 | Space of Love contributors |
| Permapeople (permapeople.org) | Plant search and companions through their API: name, layer, hardiness zones, size, edible parts, nitrogen fixing, native range, light and water. Code in `server/wedding/library.ts` and `shared/wedding/library.ts`; answers kept up to 24 hours | CC BY-SA 4.0 | "Plant data from Permapeople.org, CC BY-SA 4.0", with a link to the plant's page on permapeople.org. Everything built on it stays share-alike |
| Open-Meteo (open-meteo.com) | Ten years of daily weather at a place, from its historical archive (ERA5 reanalysis, produced by Copernicus Climate Change Service / ECMWF), and its elevation endpoint. We work out the zone, rain and warmth by month, frost dates, wind and Koppen class ourselves. Code in `server/wedding/place.ts` and `shared/wedding/place.ts`; the pin is rounded to one decimal before anything is sent, and an answer is kept for 30 days per rounded pin. Free for non-commercial use, no key, at most 2 requests in flight | CC BY 4.0 | "Climate and elevation from Open-Meteo (weather data from ERA5, Copernicus), CC BY 4.0." Shown with the facts on the Place stage |
| RESOLVE Ecoregions 2017 (Dinerstein and others, BioScience 2017) | The name of the ecoregion and its biome at a place. The shapefile is not shipped: `server/wedding/data/build-ecoregions.mjs` paints it once onto a 0.25 degree grid, and only that grid (`ecoregions.bin`) and its names (`ecoregions.json`), about 136 KB together, are committed. A derived work under the same CC BY 4.0 terms | CC BY 4.0 | "Ecoregion from RESOLVE Ecoregions 2017, CC BY 4.0." Shown with the facts on the Place stage |

Sources we plan to connect, with the terms we checked on 2026-11-25:

| Source | License | Notes |
| --- | --- | --- |
| Koppen-Geiger climate maps (Beck et al.) | CC BY 4.0 | Not used: we work the Koppen class out from Open-Meteo's own monthly figures with the standard rules |
| GBIF | CC0, CC BY or CC BY-NC per record | Which wild species are recorded near a place |
| iNaturalist | Per record | Which wild species are recorded near a place |

Not used: Plants For A Future (copyrighted, no open download). We would ask them first.
