/** @jsxRuntime automatic @jsxImportSource react */
/*
 * /space/library: the shared library of Space of Love, in four tabs. It is
 * public and indexable, and needs no design and no sign in. Designs: what
 * people chose to share, each drawn small from its public copy. Plants: our
 * own library by layer and climate. Guilds: the helpers my own rules suggest
 * for a dozen well-known trees. Wild neighbors: who can live beside you, by climate and part of the world. The tab lives in the
 * address (?tab=plants) so a link goes straight to it.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { deviceDesigns } from "@/components/wedding/journey/linkMemory";
import { libraryTakeLabel } from "@/components/wedding/journey/newBody";
import { TAKE_ANCHOR } from "@/components/wedding/journey/TakeIntoWedding";
import { Link, useLocation, useSearch } from "wouter";
import { Button, ButtonRow, Card, Chip, Eyebrow, Field, Select } from "@/components/wedding/kit";
import { LAYER_LEAF } from "@/components/wedding/map/palette";
import type { IndexEntry, Thumb } from "@shared/wedding/commons";
import { areaWords } from "@shared/wedding/geometry";
import { guildFor, STRENGTH_NOTE } from "@shared/wedding/guilds";
import { LIBRARY_CREDIT } from "@shared/wedding/library";
import { NEIGHBOR_LICENSE, NEIGHBORS, REALM_WORDS, REALMS, type Neighbor, type NeighborGroup, type Realm } from "@shared/wedding/neighbors";
import { PLANTS, plantById, type Plant, type PlantJob, type RulingId } from "@shared/wedding/plants";
import { RulingChip, RulingFilter, useRulingTagsInLibrary } from "@/components/wedding/plan/ruling";
import { RULING_TAG } from "@shared/wedding/ruling";
import { CrownIcon, MapThumb } from "@/components/wedding/map";
import { LAYERS, type Climate, type Item, type Land, type Layer } from "@shared/wedding/types";
import { listDesigns, type DesignList } from "./commonsApi";
import { SettlementsTab } from "@/components/wedding/settlement/LibraryTab";
import "@/styles/wedding.css";

type Tab = "designs" | "plants" | "guilds" | "wild" | "settlements";
const TABS: { id: Tab; label: string }[] = [
  { id: "designs", label: "Designs" },
  { id: "plants", label: "Plants" },
  { id: "guilds", label: "Guilds" },
  { id: "wild", label: "Wild neighbors" },
  // lane SETTLE: settlements their keepers chose to list
  { id: "settlements", label: "Settlements" },
];

const CLIMATES: { value: Climate; label: string }[] = [
  { value: "cold", label: "Cold" },
  { value: "temperate", label: "Temperate" },
  { value: "mediterranean", label: "Mediterranean" },
  { value: "subtropical", label: "Subtropical" },
  { value: "tropical", label: "Tropical" },
  { value: "arid", label: "Arid" },
];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/* ---------------- a card's small map ---------------- */

const WATER = "#5c9aab";
const BUILT = "#8a6b43";
const AREA = "#b9a77f";

/** A closed line drawn as one soft curve through the midpoints of its sides. */
function softLoop(pts: [number, number][]): string {
  const n = pts.length;
  if (n < 3) return "";
  const mid = (a: [number, number], b: [number, number]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const start = mid(pts[n - 1], pts[0]);
  let d = `M${start[0]},${start[1]}`;
  for (let i = 0; i < n; i++) {
    const m = mid(pts[i], pts[(i + 1) % n]);
    d += `Q${pts[i][0]},${pts[i][1]} ${m[0]},${m[1]}`;
  }
  return d + "Z";
}

export function Thumbnail({ thumb }: { thumb: Thumb | null }) {
  if (!thumb) return <div aria-hidden className="h-full w-full bg-[var(--wr-sage)]" />;
  // the design painted small by the map itself: the same hand as the shared page it opens
  return (
    <div aria-hidden className="pointer-events-none flex h-full w-full items-center justify-center overflow-hidden" style={{ background: "#e6edcc" }}>
      <MapThumb thumb={thumb} />
    </div>
  );
}

/* ---------------- tab one: designs ---------------- */

function DesignCard({ d, take }: { d: IndexEntry & { thumb: Thumb | null }; take?: string | null }) {
  return (
    <li className="flex flex-col gap-1">
      <Link href={`/space/d/${d.id}`} className="block min-h-[44px] overflow-hidden rounded-2xl border-[1.5px] border-[var(--wr-line-strong)] bg-[var(--wr-card)] text-[var(--wr-ink)] no-underline hover:border-[var(--wr-forest)]">
        <div className="aspect-[4/3] w-full border-b border-[var(--wr-line)]">
          <Thumbnail thumb={d.thumb} />
        </div>
        <div className="p-4">
          <h3 className="m-0 text-[1.15rem] font-semibold leading-snug">{d.title}</h3>
          {d.by ? <p className="wr-hint mt-1">Signed by {d.by}</p> : null}
          <p className="mt-2 text-[0.98rem] text-[var(--wr-soft)]">
            {areaWords(d.counts.areaM2)}, {d.climate}
            {d.zone !== undefined ? `, zone ${d.zone}` : ""}
          </p>
          {d.ecoregion ? <p className="m-0 text-[0.98rem] text-[var(--wr-soft)]">{d.ecoregion}</p> : null}
          <p className="mt-2 text-[0.95rem]">
            {d.counts.plants.toLocaleString("en-US")} {d.counts.plants === 1 ? "plant" : "plants"} in {d.counts.layers} of 9 layers
            {d.kind === "wedding" ? ", from a wedding's land" : ""}
          </p>
        </div>
      </Link>
      {/* R-13: a browser that holds a wedding of its own can take this design into it, from the design's own page */}
      {take ? (
        <Link href={`/space/d/${d.id}#${TAKE_ANCHOR}`} className="wr-btn wr-btn-quiet self-start" aria-label={`${take}: ${d.title}`} data-take-link>
          {take}
        </Link>
      ) : null}
    </li>
  );
}

function Designs() {
  const [climate, setClimate] = useState<Climate | "">("");
  const [kind, setKind] = useState<"" | "land" | "wedding">("");
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [got, setGot] = useState<{ state: "loading" } | { state: "offline" } | { state: "ok"; list: DesignList }>({ state: "loading" });
  const top = useRef<HTMLHeadingElement>(null);
  // R-13: read after the first paint, as the designs on this device always are
  const [take, setTake] = useState<string | null>(null);
  useEffect(() => setTake(libraryTakeLabel(deviceDesigns())), []);

  useEffect(() => {
    let alive = true;
    setGot({ state: "loading" });
    void listDesigns({ climate, kind, q, page }).then((r) => {
      if (!alive) return;
      setGot(r.ok ? { state: "ok", list: r.data } : { state: "offline" });
    });
    return () => {
      alive = false;
    };
  }, [climate, kind, q, page]);

  const move = (n: number) => {
    setPage(n);
    top.current?.focus();
  };

  return (
    <div>
      <p className="mt-3 text-[1.02rem] text-[var(--wr-soft)]">
        Designs that their people chose to share with everyone. Each one is a copy made on the day it was shared, with no names of the people, no circle and no notes. You can look, learn, and start your own from any of them.
      </p>
      <form
        className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto]"
        role="search"
        aria-label="Search the shared designs"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setQ(typed);
        }}
      >
        <Field label="Search by title or ecoregion" value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={60} />
        <div className="flex items-end">
          <Button type="submit" variant="outline" className="w-full sm:w-auto">
            Search
          </Button>
        </div>
      </form>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <Select
          label="Climate"
          value={climate}
          onChange={(e) => {
            setPage(1);
            setClimate(e.target.value as Climate | "");
          }}
          options={[{ value: "", label: "Any climate" }, ...CLIMATES]}
        />
        <Select
          label="Kind"
          value={kind}
          onChange={(e) => {
            setPage(1);
            setKind(e.target.value as "" | "land" | "wedding");
          }}
          options={[
            { value: "", label: "Any kind" },
            { value: "land", label: "Land designs" },
            { value: "wedding", label: "From a wedding" },
          ]}
        />
      </div>

      <h2 ref={top} tabIndex={-1} className="mt-6 text-[1.2rem] font-medium outline-none" aria-live="polite">
        {got.state === "ok" ? (got.list.total === 0 ? "No designs here yet" : `${got.list.total} shared ${got.list.total === 1 ? "design" : "designs"}`) : got.state === "loading" ? "Looking" : "The library is out of reach"}
      </h2>
      {got.state === "offline" ? <p className="wr-hint">Check your connection and try again in a moment.</p> : null}
      {got.state === "ok" && got.list.total === 0 ? (
        <p className="mt-2 text-[1.02rem]">
          {climate || kind || q ? "Nothing matches that. Try a wider search." : "Nobody has shared one yet. When you design your own, you can be the first: every design is private until you choose to share it."}
        </p>
      ) : null}
      {got.state === "ok" && got.list.designs.length ? (
        <ul className="mt-3 grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-2">
          {got.list.designs.map((d) => (
            <DesignCard key={d.id} d={d} take={take} />
          ))}
        </ul>
      ) : null}
      {got.state === "ok" && got.list.pages > 1 ? (
        <nav aria-label="Pages of shared designs" className="mt-5">
          <ButtonRow>
            <Button variant="outline" disabled={page <= 1} onClick={() => move(page - 1)}>
              Earlier designs
            </Button>
            <span className="wr-hint self-center">
              Page {got.list.page} of {got.list.pages}
            </span>
            <Button variant="outline" disabled={page >= got.list.pages} onClick={() => move(page + 1)}>
              Newer designs
            </Button>
          </ButtonRow>
        </nav>
      ) : null}
    </div>
  );
}

/* ---------------- tab two: plants ---------------- */

const JOB_WORD: Record<PlantJob, string> = {
  food: "food",
  nitrogen: "feeds the soil",
  mulch: "mulch",
  pollinators: "pollinators",
  ground: "covers the ground",
  pest: "against pests",
  "deep-roots": "deep roots",
  medicine: "herbs",
  scent: "scent",
  windbreak: "windbreak",
  wildlife: "wild neighbors",
};
/** The seasons as the page says them: fall, never autumn. */
const SEASON_WORD: Record<string, string> = { autumn: "fall" };

function PlantRow({ p, tags }: { p: Plant; tags: boolean }) {
  const layer = LAYERS.find((l) => l.id === p.layer);
  return (
    <li className="rounded-2xl border border-[var(--wr-line)] bg-[var(--wr-card)] p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <CrownIcon plantId={p.id} size={36} />
          <div>
            {/* a list item, not a heading: 230 plants are one list under one heading, read one by one */}
            <p className="m-0 text-[1.1rem] font-semibold leading-tight">{cap(p.name)}</p>
            {p.latin ? <p className="m-0 text-[0.95rem] italic text-[var(--wr-soft)]">{p.latin}</p> : null}
          </div>
        </div>
        <span className="flex-none text-[0.8rem] text-[var(--wr-label)]" style={{ fontFamily: "var(--wr-mono)" }}>
          {layer?.name}
        </span>
      </div>
      <p className="mt-2 text-[0.98rem] text-[var(--wr-soft)]">
        {p.climates.map(cap).join(", ")}, zones {p.zones[0]} to {p.zones[1]}. {p.heightM} m tall, {p.crownM} m across when grown.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {p.jobs.map((j) => (
          <Chip key={j} tone="river">
            {JOB_WORD[j]}
          </Chip>
        ))}
        {p.harvest.length ? <Chip tone="gold">{`Harvest: ${p.harvest.map((s) => SEASON_WORD[s] ?? s).join(", ")}`}</Chip> : null}
        {p.keeps ? <Chip tone="forest">Keeps through winter</Chip> : null}
        {tags && p.ruling ? <RulingChip id={p.ruling} /> : null}
      </div>
    </li>
  );
}

function Plants() {
  const [layer, setLayer] = useState<"" | `${Layer}`>("");
  const [climate, setClimate] = useState<Climate | "">("");
  const [body, setBody] = useState<RulingId | null>(null);
  const tags = useRulingTagsInLibrary();
  const list = useMemo(
    () => PLANTS.filter((p) => (!layer || p.layer === Number(layer)) && (!climate || p.climates.includes(climate)) && (!body || p.ruling === body)).sort((a, b) => a.layer - b.layer || a.name.localeCompare(b.name)),
    [layer, climate, body],
  );
  return (
    <div>
      <p className="mt-3 text-[1.02rem] text-[var(--wr-soft)]">
        My own library: every layer of a food forest, in every climate. Each plant says what work it does on the land, when it gives food, and whether that food keeps through a winter.
      </p>
      <p className="mt-2 text-[1.02rem] text-[var(--wr-soft)]">
        Thousands more plants come from Permapeople.org when you search inside a design. {LIBRARY_CREDIT}.
      </p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Select label="Layer" value={layer} onChange={(e) => setLayer(e.target.value as "" | `${Layer}`)} options={[{ value: "", label: "Every layer" }, ...LAYERS.map((l) => ({ value: String(l.id), label: l.name }))]} />
        <Select label="Climate" value={climate} onChange={(e) => setClimate(e.target.value as Climate | "")} options={[{ value: "", label: "Any climate" }, ...CLIMATES]} />
      </div>
      <div className="mt-4 flex flex-col gap-2">
        <p className="wr-label m-0">{RULING_TAG.filter}</p>
        <p className="m-0 text-[0.95rem] text-[var(--wr-soft)]">{RULING_TAG.filterHint}</p>
        <RulingFilter value={body} onChange={setBody} />
      </div>
      <h2 className="mt-6 text-[1.2rem] font-medium" aria-live="polite">
        {list.length} {list.length === 1 ? "plant" : "plants"}
      </h2>
      <ul className="mt-3 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2" aria-label="Plants in the library">
        {list.map((p) => (
          <PlantRow key={p.id} p={p} tags={tags} />
        ))}
      </ul>
    </div>
  );
}

/* ---------------- tab three: guilds ---------------- */

const GUILD_CLIMATES: { value: Climate; label: string; zone: number }[] = [
  { value: "temperate", label: "Temperate", zone: 6 },
  { value: "mediterranean", label: "Mediterranean", zone: 9 },
  { value: "tropical", label: "Tropical", zone: 11 },
];
/** a dozen well-known trees, each shown wherever it grows among the three */
const GUILD_TREES = ["apple", "pear", "sweet-cherry", "walnut", "olive", "fig", "almond", "carob", "avocado", "mango", "banana", "papaya"];

function landOf(climate: Climate, zone: number): Land {
  return { mode: "dream", widthM: 100, depthM: 100, hemisphere: "N", climate, zone, upIs: "N", gate: { x: 0, y: 0 }, places: [] };
}

function Guilds() {
  const [climate, setClimate] = useState<Climate>("temperate");
  const spec = GUILD_CLIMATES.find((c) => c.value === climate) ?? GUILD_CLIMATES[0];
  const guilds = useMemo(() => {
    const land = landOf(spec.value, spec.zone);
    const out: { plant: Plant; guild: NonNullable<ReturnType<typeof guildFor>> }[] = [];
    for (const id of GUILD_TREES) {
      const plant = plantById(id);
      if (!plant || !plant.climates.includes(spec.value)) continue;
      const center: Item = { id: `g-${id}`, role: "layer-plant", layer: plant.layer, plantId: plant.id, label: plant.name, at: { x: 50, y: 50 }, qty: 1, when: "day", gift: { open: false }, touchedBy: "a", touchedAt: "" };
      const guild = guildFor(center, land);
      if (guild) out.push({ plant, guild });
    }
    return out;
  }, [spec]);

  return (
    <div>
      <p className="mt-3 text-[1.02rem] text-[var(--wr-soft)]">
        A guild is a tree with a ring of helpers at its foot, each with one job. These are the guilds I suggest, built from what each plant does. They are a place to begin, never a promise of a harvest.
      </p>
      <div className="mt-4">
        <Select label="For a land that is" value={climate} onChange={(e) => setClimate(e.target.value as Climate)} options={GUILD_CLIMATES.map((c) => ({ value: c.value, label: c.label }))} />
      </div>
      <ul className="mt-4 flex list-none flex-wrap gap-2 p-0" aria-label="What the strength words mean">
        {(Object.keys(STRENGTH_NOTE) as (keyof typeof STRENGTH_NOTE)[]).map((s) => (
          <li key={s} className="text-[0.92rem] text-[var(--wr-soft)]">
            <strong className="font-semibold text-[var(--wr-ink)]">{cap(s)}.</strong> {STRENGTH_NOTE[s]}
          </li>
        ))}
      </ul>
      <h2 className="mt-6 text-[1.2rem] font-medium" aria-live="polite">
        {guilds.length} {guilds.length === 1 ? "guild" : "guilds"} for a {spec.label.toLowerCase()} land
      </h2>
      <ul className="mt-3 grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-2">
        {guilds.map(({ plant, guild }) => (
          <li key={plant.id} className="rounded-2xl border border-[var(--wr-line)] bg-[var(--wr-card)] p-4">
            <h3 className="m-0 flex items-center gap-3 text-[1.2rem] font-semibold leading-tight">
              <CrownIcon plantId={plant.id} size={40} />
              <span>The {guild.centerName} guild</span>
            </h3>
            <p className="mt-1 text-[0.95rem] text-[var(--wr-soft)]">
              Helpers within about {Math.round(guild.radiusM * 10) / 10} m of the trunk.
            </p>
            <ul className="mb-0 mt-3 list-none space-y-3 p-0">
              {guild.slots
                .filter((s) => s.candidates.length)
                .map((s) => (
                  <li key={s.job}>
                    <p className="m-0 text-[1rem] font-semibold">
                      {s.title} <Chip tone={s.strength === "well shown" ? "forest" : s.strength === "widely practiced" ? "river" : "gold"}>{cap(s.strength)}</Chip>
                    </p>
                    <p className="m-0 text-[0.95rem] text-[var(--wr-soft)]">{s.why}</p>
                    <p className="m-0 text-[0.95rem]">
                      Try {s.candidates.slice(0, 3).map((id) => plantById(id)?.name ?? id).join(", ")}
                      {s.optional ? " (if you like)" : ""}.
                    </p>
                  </li>
                ))}
            </ul>
            {guild.note ? <p className="wr-hint mt-3">{guild.note}</p> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------------- tab four: wild neighbors ---------------- */

const REALM_OPTIONS = [{ value: "", label: "Anywhere in the world" }, ...REALMS.map((r) => ({ value: r, label: cap(REALM_WORDS[r]) }))];
const WILD_GROUP: Record<NeighborGroup, string> = {
  bird: "Bird",
  mammal: "Mammal",
  amphibian: "Amphibian",
  reptile: "Reptile",
  insect: "Insect",
  other: "Other small life",
};

/** The wild neighbors that live in a climate and a part of the world. Empty choices keep everyone. */
export function wildList(climate: Climate | "", realm: Realm | ""): Neighbor[] {
  return NEIGHBORS.filter((n) => (!climate || n.climates.includes(climate)) && (!realm || n.realms.includes(realm))).sort((a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name));
}

function NeighborCard({ n }: { n: Neighbor }) {
  return (
    <li className="rounded-2xl border border-[var(--wr-line)] bg-[var(--wr-card)] p-4">
      <div className="flex items-start justify-between gap-3">
        <h3 className="m-0 text-[1.1rem] font-semibold leading-tight">{cap(n.name)}</h3>
        <span className="flex-none text-[0.8rem] text-[var(--wr-label)]" style={{ fontFamily: "var(--wr-mono)" }}>
          {WILD_GROUP[n.group]}
        </span>
      </div>
      <p className="mt-2 text-[0.98rem]">
        {n.job} <Chip tone={n.strength === "well shown" ? "forest" : n.strength === "widely practiced" ? "river" : "gold"}>{cap(n.strength)}</Chip>
      </p>
      <p className="mt-2 text-[0.98rem] text-[var(--wr-soft)]">
        <strong className="font-semibold text-[var(--wr-ink)]">The home it needs.</strong> {n.home}
      </p>
      <p className="mt-2 text-[0.95rem] text-[var(--wr-soft)]">
        <strong className="font-semibold text-[var(--wr-ink)]">A caution.</strong> {n.care}
      </p>
    </li>
  );
}

function Wild() {
  const [climate, setClimate] = useState<Climate | "">("");
  const [realm, setRealm] = useState<Realm | "">("");
  const list = useMemo(() => wildList(climate, realm), [climate, realm]);
  return (
    <div>
      <p className="mt-3 text-[1.02rem] text-[var(--wr-soft)]">
        Who can live beside you, how each one lives, and the home each one needs. They come and go as they please. Nothing here is about keeping or handling an animal, and nothing is a promise of a result.
      </p>
      <p className="mt-2 text-[1.02rem] text-[var(--wr-soft)]">These are written from ordinary natural history, and shared under {NEIGHBOR_LICENSE}.</p>
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Select label="Climate" value={climate} onChange={(e) => setClimate(e.target.value as Climate | "")} options={[{ value: "", label: "Any climate" }, ...CLIMATES]} />
        <Select label="Part of the world" value={realm} onChange={(e) => setRealm(e.target.value as Realm | "")} options={REALM_OPTIONS} />
      </div>
      <ul className="mt-4 flex list-none flex-wrap gap-2 p-0" aria-label="What the strength words mean">
        {(Object.keys(STRENGTH_NOTE) as (keyof typeof STRENGTH_NOTE)[]).map((s) => (
          <li key={s} className="text-[0.92rem] text-[var(--wr-soft)]">
            <strong className="font-semibold text-[var(--wr-ink)]">{cap(s)}.</strong> {STRENGTH_NOTE[s]}
          </li>
        ))}
      </ul>
      <h2 className="mt-6 text-[1.2rem] font-medium" aria-live="polite">
        {list.length} {list.length === 1 ? "neighbor" : "neighbors"}
      </h2>
      {list.length === 0 ? (
        <p className="mt-2 text-[1.02rem] text-[var(--wr-soft)]">None of ours are written for that mix yet. Try any climate, or any part of the world.</p>
      ) : (
        <ul className="mt-3 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2">
          {list.map((n) => (
            <NeighborCard key={n.id} n={n} />
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------------- the page ---------------- */

export default function Library() {
  const search = useSearch();
  const [location, navigate] = useLocation();
  const tab = useMemo<Tab>(() => {
    const v = new URLSearchParams(search).get("tab");
    return TABS.some((t) => t.id === v) ? (v as Tab) : "designs";
  }, [search]);
  const pick = useCallback((t: Tab) => navigate(`${location}${t === "designs" ? "" : `?tab=${t}`}`, { replace: true }), [location, navigate]);
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  // on a phone the tabs scroll sideways: the chosen one is always brought fully into view, and a soft fade marks
  // an edge with more tabs past it, so no tab is ever cut off mid-word with nothing to say so
  const row = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });
  const readEdges = useCallback(() => {
    const r = row.current;
    if (!r) return;
    setEdges({ left: r.scrollLeft > 2, right: r.scrollLeft + r.clientWidth < r.scrollWidth - 2 });
  }, []);
  const placeTabs = useCallback(() => {
    const r = row.current;
    const el = refs.current[tab];
    if (r && el && r.scrollWidth > r.clientWidth + 2) {
      // the first tab left in view begins whole, never cut mid-word: the chosen one, or a whole tab before it
      const least = el.offsetLeft + el.offsetWidth + 32 - r.clientWidth;
      const whole = Object.values(refs.current).find((t) => !!t && t.offsetLeft >= least);
      r.scrollLeft = el.offsetLeft - 8 < r.scrollLeft || least <= 0 ? Math.max(0, Math.min(el.offsetLeft - 8, r.scrollLeft)) : whole && whole.offsetLeft <= el.offsetLeft ? whole.offsetLeft : least;
    }
    readEdges();
  }, [tab, readEdges]);
  useEffect(() => {
    placeTabs();
    // the web fonts can widen the tabs a moment later: place them again once they are in
    let alive = true;
    void document.fonts?.ready.then(() => alive && placeTabs());
    window.addEventListener("resize", placeTabs);
    return () => {
      alive = false;
      window.removeEventListener("resize", placeTabs);
    };
  }, [placeTabs]);

  const onKey = (e: KeyboardEvent, i: number) => {
    const to = e.key === "ArrowRight" ? (i + 1) % TABS.length : e.key === "ArrowLeft" ? (i + TABS.length - 1) % TABS.length : e.key === "Home" ? 0 : e.key === "End" ? TABS.length - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    pick(TABS[to].id);
    refs.current[TABS[to].id]?.focus();
  };

  return (
    <div className="wr min-h-screen pt-24 md:pt-28">
      <div className="mx-auto w-full max-w-[52rem] px-4 pb-16">
        <header>
          <Link href="/space" className="wr-btn wr-btn-quiet mb-2 -ml-3">
            Part of Space of Love
          </Link>
          <Eyebrow>So we can all learn from each other</Eyebrow>
          <h1 className="wr-title">The shared library</h1>
          <p className="wr-lead">
            One library across every design. See what others have shared, which plants work in which climates, and which helpers a tree likes to have at its foot. Everything you design stays private until you choose to share it.
          </p>
        </header>

        <div className="relative mt-6">
        <div ref={row} onScroll={readEdges} role="tablist" aria-label="The shared library" className="relative flex gap-1 overflow-x-auto border-b border-[var(--wr-line-strong)] pb-0 [scrollbar-width:none]">
          {TABS.map((t, i) => (
            <button
              key={t.id}
              ref={(el) => {
                refs.current[t.id] = el;
              }}
              role="tab"
              type="button"
              id={`lib-tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls={`lib-panel-${t.id}`}
              tabIndex={tab === t.id ? 0 : -1}
              onClick={() => pick(t.id)}
              onKeyDown={(e) => onKey(e, i)}
              className={`min-h-[44px] flex-none whitespace-nowrap rounded-t-xl border-[1.5px] border-b-0 px-3 text-[0.98rem] ${tab === t.id ? "border-[var(--wr-line-strong)] bg-[var(--wr-card)] font-semibold text-[var(--wr-ink)]" : "border-transparent bg-transparent text-[var(--wr-soft)]"}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        {edges.left ? <div aria-hidden className="pointer-events-none absolute bottom-[1.5px] left-0 top-0 w-12 bg-gradient-to-r from-[var(--wr-paper)] from-40% to-transparent" /> : null}
        {edges.right ? <div aria-hidden className="pointer-events-none absolute bottom-[1.5px] right-0 top-0 w-8 bg-gradient-to-l from-[var(--wr-paper)] to-transparent" /> : null}
        </div>
        <div role="tabpanel" id={`lib-panel-${tab}`} aria-labelledby={`lib-tab-${tab}`} tabIndex={0} className="outline-none">
          {tab === "designs" ? <Designs /> : tab === "plants" ? <Plants /> : tab === "guilds" ? <Guilds /> : tab === "settlements" ? <SettlementsTab /> : <Wild />}
        </div>
      </div>
    </div>
  );
}
