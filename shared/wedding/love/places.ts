/*
 * Birth towns, searched on the person's own device.
 *
 * COPIED FROM village-os (https://github.com/ReGen-Civics/village-os,
 * AGPL-3.0-or-later), file client/src/components/geneKeys/places.ts at commit
 * 04e7309e. Changed here: the list is bundled (./towns.ts, loaded only when the
 * birth form opens) instead of fetched from village-os's server, and it carries
 * no coordinates, so nothing about a birth is ever asked of anyone. A town only
 * names the clock (the IANA time zone) a birth time is read in. When a town is
 * not in the list, a person picks the time zone itself (`allZones`).
 * Town names: GeoNames (CC BY 4.0).
 */

export interface Town {
  name: string;
  /** lower case, accents folded, for matching */
  key: string;
  country: string;
  zone: string;
}

export function fold(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function parseTowns(text: string): Town[] {
  const lines = text.split(/\r?\n/);
  let i = lines[0]?.startsWith("#") ? 1 : 0;
  const zones: string[] = [];
  for (; i < lines.length && lines[i] !== ""; i++) zones.push(lines[i]);
  const out: Town[] = [];
  for (i += 1; i < lines.length; i++) {
    const [name, ascii, country, z] = lines[i].split("\t");
    const zone = zones[parseInt(z ?? "", 36)];
    if (!name || !zone) continue;
    out.push({ name, key: fold(ascii || name), country: country ?? "", zone });
  }
  return out;
}

let loading: Promise<Town[]> | null = null;

/** The bundled list, read once per page load. A separate chunk, fetched from this site only. */
export function loadTowns(): Promise<Town[]> {
  loading ??= import("./towns").then((m) => parseTowns(m.TOWNS)).catch((e) => {
    loading = null;
    throw e;
  });
  return loading;
}

/** Up to `max` towns whose name, or a word in it, starts with what was typed. Biggest first. */
export function searchTowns(towns: Town[], typed: string, max = 6): Town[] {
  const k = fold(typed.trim());
  if (k.length < 2) return [];
  const out: Town[] = [];
  const seen = new Set<string>();
  for (const p of towns) {
    if (out.length >= max) break;
    if (p.key.startsWith(k) || p.key.includes(` ${k}`)) {
      const id = `${p.name}|${p.country}|${p.zone}`;
      if (!seen.has(id)) {
        seen.add(id);
        out.push(p);
      }
    }
  }
  return out;
}

let regions: Intl.DisplayNames | null = null;
export function countryName(code: string): string {
  try {
    regions ??= new Intl.DisplayNames(["en"], { type: "region" });
    return regions.of(code) ?? code;
  } catch {
    return code;
  }
}

const zoneWords = new Map<string, string>();
/** "Mountain Time", or the zone's own city when the browser has no name for it. */
export function zoneName(zone: string): string {
  const known = zoneWords.get(zone);
  if (known) return known;
  let label = `${zone.split("/").pop()?.replace(/_/g, " ") ?? zone} time`;
  try {
    const part = new Intl.DateTimeFormat("en", { timeZone: zone, timeZoneName: "longGeneric" })
      .formatToParts(new Date())
      .find((p) => p.type === "timeZoneName");
    if (part && !part.value.startsWith("GMT")) label = part.value;
  } catch {
    // an unknown zone keeps the city label
  }
  zoneWords.set(zone, label);
  return label;
}

/** Whether this browser knows the zone (a zone typed by hand, or kept from another phone). */
export function zoneKnown(zone: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** Every time zone this browser knows, for a person whose town is not in the list. */
export function allZones(): string[] {
  try {
    const f = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf;
    const list = f ? f("timeZone") : [];
    if (list.length) return list;
  } catch {
    /* an older browser */
  }
  return ["UTC"];
}
