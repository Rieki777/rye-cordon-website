/** @jsxRuntime automatic @jsxImportSource react */
/*
 * /space/library: the shared library of Space of Love, in five tabs. It is
 * public and indexable, and needs no design and no sign in. Designs: what
 * people chose to share, each drawn small from its public copy. Plants: our
 * own library by layer and climate. Guilds: the helpers my own rules suggest
 * for a dozen well-known trees. Wild neighbors: who can live beside you, by
 * climate and part of the world. Settlements: the ones their keepers listed.
 *
 * The shelf at the top always holds something: the sample land, and a place
 * kept open for yours. The tab and every filter live in the address
 * (?tab=plants&climate=cold&q=apple), so a link goes straight to what it
 * shows and Back finds it again. With no tab in the address the page opens on
 * the designs, or on the plants while nobody has shared a design.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ChevronDown, Search } from "lucide-react";
import { Link, useLocation, useSearch } from "wouter";
import { deviceDesigns } from "@/components/wedding/journey/linkMemory";
import { libraryTakeLabel } from "@/components/wedding/journey/newBody";
import { TAKE_ANCHOR } from "@/components/wedding/journey/TakeIntoWedding";
import { Button, ButtonRow, Chip, Field, Select } from "@/components/wedding/kit";
import { CrownIcon, MapThumb } from "@/components/wedding/map";
import { RulingChip, RulingFilter, useRulingTagsInLibrary } from "@/components/wedding/plan/ruling";
import { SettlementsTab } from "@/components/wedding/settlement/LibraryTab";
import type { IndexEntry, Thumb } from "@shared/wedding/commons";
import { SPACE } from "@shared/wedding/copy";
import { areaWords } from "@shared/wedding/geometry";
import { guildFor, STRENGTH_NOTE, type GuildSlot } from "@shared/wedding/guilds";
import { LIBRARY_CREDIT } from "@shared/wedding/library";
import { NEIGHBOR_LICENSE, NEIGHBORS, REALM_WORDS, REALMS, type Neighbor, type NeighborGroup, type Realm } from "@shared/wedding/neighbors";
import { PLANTS, plantById, type Plant, type PlantJob, type RulingId } from "@shared/wedding/plants";
import { RULING_TAG } from "@shared/wedding/ruling";
import { LAYERS, type Climate, type Item, type Land } from "@shared/wedding/types";
import { listDesigns, type Asked, type DesignList } from "./commonsApi";
import "@/styles/journal.css";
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
  { value: "arid", label: "Dry" },
];
/** the climate as the menu says it, so a card and the menu use one word */
const CLIMATE_WORD = Object.fromEntries(CLIMATES.map((c) => [c.value, c.label])) as Record<Climate, string>;
const ANY_CLIMATE = [{ value: "", label: "Any climate" }, ...CLIMATES];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const MARKS = new RegExp("\\p{M}", "gu");
/** letters of their own that carry no mark to take off, as a phone types them */
const PLAIN: Record<string, string> = { "\u00f8": "o", "\u0142": "l", "\u0111": "d", "\u00df": "ss", "\u00e6": "ae", "\u0153": "oe" };
/** Letters as a phone types them: no accents, all small. The designs are searched on the server, with the same fold (server/wedding/commons.ts). */
const fold = (s: string) => s.normalize("NFD").replace(MARKS, "").toLowerCase().replace(/[\u00f8\u0142\u0111\u00df\u00e6\u0153]/g, (c) => PLAIN[c]);

/* ---------------- what the address holds ---------------- */

interface Filters {
  get: (name: string) => string;
  /** change some of them; an empty value leaves the address */
  set: (patch: Record<string, string>) => void;
}

/** One of `known`, or nothing: an address can be typed by hand. */
const oneOf = <T extends string>(v: string, known: readonly T[]): T | "" => ((known as readonly string[]).includes(v) ? (v as T) : "");
const climateOf = (f: Filters) => oneOf(f.get("climate"), CLIMATES.map((c) => c.value));

/**
 * What a person types, at once on the page and a moment later in the address
 * (a browser refuses an address that changes with every letter).
 */
function useTyped(f: Filters): [string, (v: string) => void] {
  const kept = f.get("q");
  const [typed, setTyped] = useState(kept);
  const sent = useRef(kept);
  useEffect(() => {
    if (kept !== sent.current) {
      sent.current = kept;
      setTyped(kept);
    }
  }, [kept]);
  const set = f.set;
  useEffect(() => {
    if (typed.trim() === sent.current) return;
    const t = window.setTimeout(() => {
      sent.current = typed.trim();
      set({ q: sent.current });
    }, 350);
    return () => window.clearTimeout(t);
  }, [typed, set]);
  return [typed, setTyped];
}

/* ---------------- a long list, a dozen at a time ---------------- */

const DOZEN = 12;

/**
 * Twelve cards (or `first` of them), and a button for twelve more that hands
 * the focus to the first new one. `whole` keeps the rest in the page, folded
 * away, for a list short enough to be there from the start. Give it a new key
 * when the list changes.
 */
function Dozens<T extends { id: string }>({ items, card, label, more, whole, first = DOZEN }: { items: T[]; card: (item: T) => ReactNode; label: string; more: string; whole?: boolean; first?: number }) {
  const [shown, setShown] = useState(first);
  const [fresh, setFresh] = useState(-1);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (fresh >= 0) (list.current?.children[fresh] as HTMLElement | undefined)?.focus();
  }, [fresh]);
  const left = items.length - shown;
  return (
    <>
      <ul ref={list} className="sd-cards" aria-label={label}>
        {(whole ? items : items.slice(0, shown)).map((item, i) => (
          <li key={item.id} className="sd-card" hidden={i >= shown} tabIndex={i === fresh ? -1 : undefined}>
            {card(item)}
          </li>
        ))}
      </ul>
      {left > 0 ? (
        <ButtonRow className="sd-more">
          <Button
            variant="outline"
            onClick={() => {
              setFresh(shown);
              setShown(shown + DOZEN);
            }}
          >
            Show {Math.min(DOZEN, left)} more
          </Button>
          <span className="wr-hint">
            {shown} of {items.length} {more}
          </span>
        </ButtonRow>
      ) : null}
    </>
  );
}

/** A drawer of the library: a name, what is in it, how many, and a chevron. Its cards are drawn only while it is open, unless `whole`. */
function Drawer({ icon, title, hint, count, startOpen, whole, children }: { icon?: ReactNode; title: string; hint?: string; count: number; startOpen: boolean; whole?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(startOpen);
  return (
    <details className="sd-drawer" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        {icon}
        <span className="sd-drawer-words">
          <h3 className="jr-h3">{title}</h3>
          {hint ? <span>{hint}</span> : null}
        </span>
        <span className="sd-count">{count}</span>
        <ChevronDown aria-hidden="true" />
      </summary>
      {open || whole ? <div className="sd-drawer-in">{children}</div> : null}
    </details>
  );
}

/* ---------------- tab one: designs ---------------- */

/** The design painted small by the map itself: the same hand as the shared page it opens. */
function Thumbnail({ thumb }: { thumb: Thumb | null }) {
  return (
    <div aria-hidden className="sd-thumb">
      {thumb ? <MapThumb thumb={thumb} /> : null}
    </div>
  );
}

function DesignCard({ d, take }: { d: IndexEntry & { thumb: Thumb | null }; take?: string | null }) {
  return (
    <li className="flex flex-col gap-1">
      <Link href={`/space/d/${d.id}`} className="sd-design">
        <Thumbnail thumb={d.thumb} />
        <div className="sd-design-words">
          <h3 className="jr-h3">{d.title}</h3>
          {d.by ? <p>Signed by {d.by}</p> : null}
          <p>
            {areaWords(d.counts.areaM2)}, {CLIMATE_WORD[d.climate].toLowerCase()}
            {d.zone !== undefined ? `, zone ${d.zone}` : ""}
          </p>
          {d.ecoregion ? <p>{d.ecoregion}</p> : null}
          <p className="sd-ink">
            {d.counts.plants.toLocaleString("en-US")} {d.counts.plants === 1 ? "plant" : "plants"}, {d.counts.layers} of 9 layers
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

type Shelf = { state: "loading" } | { state: "offline" } | { state: "ok"; list: DesignList };
const shelfOf = (r: Asked<DesignList> | null): Shelf => (!r ? { state: "loading" } : r.ok ? { state: "ok", list: r.data } : { state: "offline" });

/** `first` is the whole shelf's first page, which the page above has already asked for. */
function Designs({ f, first, onPlants }: { f: Filters; first: Asked<DesignList> | null; onPlants: () => void }) {
  const climate = climateOf(f);
  const kind = oneOf(f.get("kind"), ["land", "wedding"] as const);
  const q = f.get("q");
  const page = Math.max(1, Math.floor(Number(f.get("page"))) || 1);
  const asking = !!(climate || kind || q);
  const [typed, setTyped] = useState(q);
  useEffect(() => setTyped(q), [q]);
  const [got, setGot] = useState<Shelf>({ state: "loading" });
  const top = useRef<HTMLHeadingElement>(null);
  // R-13: read after the first paint, as the designs on this device always are
  const [take, setTake] = useState<string | null>(null);
  useEffect(() => setTake(libraryTakeLabel(deviceDesigns())), []);

  const plain = !asking && page === 1;
  useEffect(() => {
    if (plain) return;
    let alive = true;
    setGot({ state: "loading" });
    void listDesigns({ climate, kind, q, page }).then((r) => {
      if (alive) setGot(shelfOf(r));
    });
    return () => {
      alive = false;
    };
  }, [plain, climate, kind, q, page]);
  const now = plain ? shelfOf(first) : got;

  const move = (n: number) => {
    f.set({ page: n > 1 ? String(n) : "" });
    top.current?.focus();
  };
  const bare = plain && now.state === "ok" && now.list.total === 0;

  return (
    <div>
      <p className="sd-intro">
        Designs that their people chose to share with everyone. Each one is a copy made on the day it was shared. It carries no names unless its people signed it, and none of their notes or their circle. You can look, learn, and start your own from any of them.
      </p>
      {/* a search box over an empty shelf only says that nobody is here */}
      {bare ? null : (
        <>
          <form
            className="sd-search"
            role="search"
            aria-label="Search the shared designs"
            onSubmit={(e) => {
              e.preventDefault();
              f.set({ q: typed.trim(), page: "" });
            }}
          >
            <Field label="Search by title, signature or ecoregion" value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={60} />
            <Button type="submit" variant="outline">
              Search
            </Button>
          </form>
          <div className="sd-filters">
            <Select label="Climate" value={climate} onChange={(e) => f.set({ climate: e.target.value, page: "" })} options={ANY_CLIMATE} />
            <Select
              label="Kind"
              value={kind}
              onChange={(e) => f.set({ kind: e.target.value, page: "" })}
              options={[
                { value: "", label: "Any kind" },
                { value: "land", label: "Land designs" },
                { value: "wedding", label: "From a wedding" },
              ]}
            />
          </div>
        </>
      )}

      <h2 ref={top} tabIndex={-1} className="sd-tally" aria-live="polite">
        {now.state === "loading"
          ? "Looking"
          : now.state === "offline"
            ? "The library is out of reach"
            : now.list.total > 0
              ? `${now.list.total} shared ${now.list.total === 1 ? "design" : "designs"}`
              : asking
                ? "Nothing matches that"
                : "No designs here yet"}
      </h2>
      {now.state === "offline" ? <p className="wr-hint">Check your connection and try again in a moment. The plants, the guilds and the wild neighbors are here either way.</p> : null}
      {now.state === "ok" && now.list.total === 0 ? (
        asking ? (
          <>
            <p className="mt-2">Try a wider search.</p>
            <ButtonRow>
              <Button
                variant="outline"
                onClick={() => {
                  f.set({ climate: "", kind: "", q: "", page: "" });
                  // this button goes with the empty shelf: the count keeps the reader's place
                  top.current?.focus();
                }}
              >
                Show every design
              </Button>
            </ButtonRow>
          </>
        ) : (
          <>
            <p className="sd-intro">Nobody has shared one yet, so the first place on the shelf is yours. Every design is private until you choose to share it.</p>
            <ButtonRow>
              <Button href="/w/new?way=land">Design a piece of land</Button>
              <Button variant="outline" onClick={onPlants}>
                Browse {PLANTS.length} plants
              </Button>
            </ButtonRow>
          </>
        )
      ) : null}
      {now.state === "ok" && now.list.designs.length ? (
        <ul className="sd-designs">
          {now.list.designs.map((d) => (
            <DesignCard key={d.id} d={d} take={take} />
          ))}
        </ul>
      ) : null}
      {/* the shelf is kept newest first */}
      {now.state === "ok" && now.list.pages > 1 ? (
        <nav aria-label="Pages of shared designs" className="mt-5">
          <ButtonRow>
            <Button variant="outline" disabled={page <= 1} onClick={() => move(page - 1)}>
              Newer designs
            </Button>
            <span className="wr-hint self-center">
              Page {now.list.page} of {now.list.pages}
            </span>
            <Button variant="outline" disabled={page >= now.list.pages} onClick={() => move(page + 1)}>
              Older designs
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
const BODIES: readonly RulingId[] = ["sun", "moon", "venus", "mars", "mercury"];
/** a plant's names as the search box reads them */
const PLANT_WORDS = new Map(PLANTS.map((p) => [p.id, fold(`${p.name} ${p.latin ?? ""}`)]));

function PlantCard({ p, tags, layer }: { p: Plant; tags: boolean; layer?: string }) {
  return (
    <>
      <div className="sd-plant">
        <CrownIcon plantId={p.id} size={44} />
        <div>
          {/* a list item, not a heading: the plants are one list under one heading, read one by one */}
          <p className="sd-name">{cap(p.name)}</p>
          {p.latin ? <p className="sd-latin">{p.latin}</p> : null}
        </div>
        {layer ? <span className="sd-tag">{layer}</span> : null}
      </div>
      <p>
        {p.climates.map((c) => CLIMATE_WORD[c]).join(", ")}, zones {p.zones[0]} to {p.zones[1]}. {p.heightM} m tall, {p.crownM} m across when grown.
      </p>
      {p.jobs.length ? <p className="sd-ink">{cap(p.jobs.map((j) => JOB_WORD[j]).join(", "))}.</p> : null}
      {p.harvest.length || p.keeps || (tags && p.ruling) ? (
        <div className="sd-chips">
          {p.harvest.length ? <Chip tone="gold">{`Harvest: ${p.harvest.map((s) => SEASON_WORD[s] ?? s).join(", ")}`}</Chip> : null}
          {p.keeps ? <Chip>Keeps through winter</Chip> : null}
          {tags && p.ruling ? <RulingChip id={p.ruling} /> : null}
        </div>
      ) : null}
    </>
  );
}

function Plants({ f }: { f: Filters }) {
  const [typed, setTyped] = useTyped(f);
  const layer = oneOf(f.get("layer"), LAYERS.map((l) => String(l.id)));
  const climate = climateOf(f);
  const body = oneOf(f.get("body"), BODIES) || null;
  // the fold is the reader's own: letting go of a choice inside it never shuts it on them
  const [bodyOpen, setBodyOpen] = useState(!!body);
  const tally = useRef<HTMLHeadingElement>(null);
  const tags = useRulingTagsInLibrary();
  const list = useMemo(() => {
    const words = fold(typed).split(/\s+/).filter(Boolean);
    return PLANTS.filter(
      (p) =>
        (!layer || p.layer === Number(layer)) &&
        (!climate || p.climates.includes(climate)) &&
        (!body || p.ruling === body) &&
        words.every((w) => PLANT_WORDS.get(p.id)?.includes(w)),
    ).sort((a, b) => a.layer - b.layer || a.name.localeCompare(b.name));
  }, [typed, layer, climate, body]);
  // looking for something in particular shows one list; looking around shows the forest's own layers, as drawers
  const flat = !!(typed.trim() || layer || body);
  // a drawer already says which layer it holds
  const card = (p: Plant) => <PlantCard p={p} tags={tags} layer={flat ? LAYERS.find((l) => l.id === p.layer)?.name : undefined} />;
  const clear = () => {
    setTyped("");
    f.set({ q: "", layer: "", climate: "", body: "" });
    // the button that was pressed leaves the page: the count keeps the reader's place
    tally.current?.focus();
  };
  return (
    <div>
      <p className="sd-intro">My own library: every layer of a food forest, in every climate. Each plant says what work it does on the land, when it gives food, and whether that food keeps through a winter.</p>
      <div className="sd-find">
        <form className="sd-search is-plants" role="search" aria-label="Search the plants" onSubmit={(e) => e.preventDefault()}>
          <Search aria-hidden="true" />
          <Field label="Find a plant" hint="By its common name or its Latin one." type="search" value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={60} autoComplete="off" enterKeyHint="search" />
        </form>
        <div className="sd-filters">
          <Select label="Layer" value={layer} onChange={(e) => f.set({ layer: e.target.value })} options={[{ value: "", label: "Every layer" }, ...LAYERS.map((l) => ({ value: String(l.id), label: l.name }))]} />
          <Select label="Climate" value={climate} onChange={(e) => f.set({ climate: e.target.value })} options={ANY_CLIMATE} />
        </div>
      </div>
      <details className="wr-fold" open={bodyOpen} onToggle={(e) => setBodyOpen(e.currentTarget.open)}>
        <summary>
          {RULING_TAG.filter}
          <ChevronDown aria-hidden="true" />
        </summary>
        <p>{RULING_TAG.filterHint}</p>
        <RulingFilter value={body} onChange={(v) => f.set({ body: v ?? "" })} className="mb-4" />
      </details>
      <h2 ref={tally} tabIndex={-1} className="sd-tally" aria-live="polite">
        {list.length} {list.length === 1 ? "plant" : "plants"}
      </h2>
      {list.length === 0 ? <p className="sd-intro">None of mine go by that here. Try fewer letters, or any climate.</p> : null}
      {typed || layer || climate || body ? (
        <ButtonRow className="sd-clear">
          <Button variant="quiet" onClick={clear}>
            Show every plant
          </Button>
        </ButtonRow>
      ) : null}
      {flat ? (
        <Dozens key={`${fold(typed)}|${layer}|${climate}|${body}`} items={list} card={card} label="Plants in the library" more="plants" />
      ) : (
        <div className="sd-drawers">
          {LAYERS.map((l, i) => {
            const items = list.filter((p) => p.layer === l.id);
            return items.length ? (
              <Drawer key={l.id} icon={<CrownIcon layer={l.id} size={44} />} title={l.name} hint={l.hint} count={items.length} startOpen={i === 0}>
                {/* the drawer stays as it was when the climate changes; only its cards start over. The first one opens short, so the layers under it are soon in sight */}
                <Dozens key={climate} first={i === 0 ? 6 : DOZEN} items={items} card={card} label={`Plants in the library: ${l.name.toLowerCase()}`} more="plants" />
              </Drawer>
            ) : null;
          })}
        </div>
      )}
      <p className="wr-hint mt-6">Thousands more plants come from Permapeople.org when you search inside a design. {LIBRARY_CREDIT}.</p>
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
const plantName = (id: string) => plantById(id)?.name ?? id;

/** What the three strength words mean, said once above the cards that use them. */
function Strengths() {
  return (
    <ul className="sd-strengths" aria-label="What the strength words mean">
      {(Object.keys(STRENGTH_NOTE) as (keyof typeof STRENGTH_NOTE)[]).map((s) => (
        <li key={s}>
          <strong>{cap(s)}.</strong> {STRENGTH_NOTE[s]}
        </li>
      ))}
    </ul>
  );
}

/** The tree from above, with one helper of each job around its foot. */
function GuildRing({ center, helpers }: { center: string; helpers: string[] }) {
  return (
    <div className="sd-ring" aria-hidden="true">
      <CrownIcon plantId={center} size={92} />
      {helpers.map((id, i) => {
        const a = (i / helpers.length) * Math.PI * 2 - Math.PI / 2;
        return (
          <span key={id} style={{ left: `${50 + Math.cos(a) * 40}%`, top: `${50 + Math.sin(a) * 40}%` }}>
            <CrownIcon plantId={id} size={34} />
          </span>
        );
      })}
    </div>
  );
}

function Guilds({ f }: { f: Filters }) {
  const spec = GUILD_CLIMATES.find((c) => c.value === f.get("climate")) ?? GUILD_CLIMATES[0];
  const guilds = useMemo(() => {
    const land = landOf(spec.value, spec.zone);
    const out: { plant: Plant; radiusM: number; name: string; note?: string; slots: GuildSlot[] }[] = [];
    for (const id of GUILD_TREES) {
      const plant = plantById(id);
      if (!plant || !plant.climates.includes(spec.value)) continue;
      const center: Item = { id: `g-${id}`, role: "layer-plant", layer: plant.layer, plantId: plant.id, label: plant.name, at: { x: 50, y: 50 }, qty: 1, when: "day", gift: { open: false }, touchedBy: "a", touchedAt: "" };
      const guild = guildFor(center, land);
      if (guild) out.push({ plant, radiusM: guild.radiusM, name: guild.centerName, note: guild.note, slots: guild.slots.filter((s) => s.candidates.length) });
    }
    return out;
  }, [spec]);
  // each job is explained once, above the trees, instead of again on every card
  const jobs = useMemo(() => {
    const seen = new Map<string, GuildSlot>();
    for (const g of guilds) for (const s of g.slots) if (!seen.has(s.job)) seen.set(s.job, s);
    return Array.from(seen.values());
  }, [guilds]);
  // trees that ask for the very same helpers stand on one card, with the helpers said once beside them
  const groups = useMemo(() => {
    const by = new Map<string, typeof guilds>();
    for (const g of guilds) {
      const helpers = g.slots.map((s) => `${s.job}:${s.candidates.slice(0, 3).join(",")}`).join("|");
      by.set(helpers, [...(by.get(helpers) ?? []), g]);
    }
    return Array.from(by.values());
  }, [guilds]);

  return (
    <div>
      <p className="sd-intro">
        A guild is a tree with a ring of helpers at its foot, each with one job. These are the guilds I suggest, built from what each plant does. They are a place to begin, never a promise of a harvest.
      </p>
      <div className="sd-filters is-one">
        <Select label="For a land that is" value={spec.value} onChange={(e) => f.set({ climate: e.target.value })} options={GUILD_CLIMATES.map((c) => ({ value: c.value, label: c.label }))} />
      </div>
      <details className="wr-fold">
        <summary>
          What each helper does, and how sure growers are
          <ChevronDown aria-hidden="true" />
        </summary>
        <dl className="sd-jobs">
          {jobs.map((s) => (
            <div key={s.job}>
              <dt>
                {s.title} <span className="sd-tag">{cap(s.strength)}</span>
              </dt>
              <dd>{s.why}</dd>
            </div>
          ))}
        </dl>
        <Strengths />
      </details>
      <h2 className="sd-tally" aria-live="polite">
        {guilds.length} {guilds.length === 1 ? "guild" : "guilds"} for a {spec.label.toLowerCase()} land
      </h2>
      <ul className="sd-guilds">
        {groups.map((trees) => (
          <li key={trees[0].plant.id} className="sd-guild">
            <div className="sd-guild-trees">
              {trees.map((g) => (
                <div key={g.plant.id}>
                  <GuildRing center={g.plant.id} helpers={Array.from(new Set(g.slots.map((s) => s.candidates[0]))).slice(0, 9)} />
                  <h3 className="jr-h3">The {g.name} guild</h3>
                  <p>Helpers within about {Math.round(g.radiusM * 10) / 10} m of the trunk.</p>
                  {g.note ? <p>{g.note}</p> : null}
                </div>
              ))}
            </div>
            <ul className="sd-helpers">
              {trees[0].slots.map((s) => (
                <li key={s.job}>
                  <strong>{s.title}:</strong> {s.candidates.slice(0, 3).map(plantName).join(", ")}
                  {s.optional ? " (if\u00a0you\u00a0like)" : ""}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------------- tab four: wild neighbors ---------------- */

const REALM_OPTIONS = [{ value: "", label: "Anywhere in the world" }, ...REALMS.map((r) => ({ value: r, label: cap(REALM_WORDS[r]) }))];
const WILD_GROUP: Record<NeighborGroup, { one: string; many: string }> = {
  bird: { one: "Bird", many: "Birds" },
  mammal: { one: "Mammal", many: "Mammals" },
  amphibian: { one: "Amphibian", many: "Amphibians" },
  reptile: { one: "Reptile", many: "Reptiles" },
  insect: { one: "Insect", many: "Insects" },
  other: { one: "Other small life", many: "Other small life" },
};

/** The wild neighbors that live in a climate and a part of the world. Empty choices keep everyone. */
export function wildList(climate: Climate | "", realm: Realm | ""): Neighbor[] {
  return NEIGHBORS.filter((n) => (!climate || n.climates.includes(climate)) && (!realm || n.realms.includes(realm))).sort((a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name));
}

function NeighborCard({ n }: { n: Neighbor }) {
  return (
    <>
      <div className="sd-plant">
        <h4 className="sd-name">{cap(n.name)}</h4>
        <span className="sd-tag">{cap(n.strength)}</span>
      </div>
      <p className="sd-ink">{n.job}</p>
      <p>
        <strong>The home it needs.</strong> {n.home}
      </p>
      <p>
        <strong>A caution.</strong> {n.care}
      </p>
    </>
  );
}

function Wild({ f }: { f: Filters }) {
  const climate = climateOf(f);
  const realm = oneOf(f.get("realm"), REALMS);
  const list = useMemo(() => wildList(climate, realm), [climate, realm]);
  const groups = (Object.keys(WILD_GROUP) as NeighborGroup[]).map((g) => ({ g, items: list.filter((n) => n.group === g) })).filter((x) => x.items.length);
  return (
    <div>
      <p className="sd-intro">
        Who can live beside you, how each one lives, and the home each one needs. They come and go as they please. Nothing here is about keeping or handling an animal, and nothing is a promise of a result.
      </p>
      <div className="sd-filters">
        <Select label="Climate" value={climate} onChange={(e) => f.set({ climate: e.target.value })} options={ANY_CLIMATE} />
        <Select label="Part of the world" value={realm} onChange={(e) => f.set({ realm: e.target.value })} options={REALM_OPTIONS} />
      </div>
      <Strengths />
      <h2 className="sd-tally" aria-live="polite">
        {list.length} {list.length === 1 ? "neighbor" : "neighbors"}
      </h2>
      {list.length === 0 ? <p className="sd-intro">None of ours are written for that mix yet. Try any climate, or any part of the world.</p> : null}
      <div className="sd-drawers">
        {groups.map(({ g, items }, i) => (
          <Drawer key={g} title={WILD_GROUP[g].many} count={items.length} startOpen={i === 0} whole>
            <Dozens key={`${climate}|${realm}`} items={items} card={(n) => <NeighborCard n={n} />} label={WILD_GROUP[g].many} more="neighbors" whole />
          </Drawer>
        ))}
      </div>
      <p className="wr-hint mt-6">These are written from ordinary natural history, and shared under {NEIGHBOR_LICENSE}.</p>
    </div>
  );
}

/* ---------------- the page ---------------- */

export default function Library() {
  const search = useSearch();
  const [location, navigate] = useLocation();
  // the whole shelf's first page, asked for once: it also says which tab to open on when the address names none
  const [first, setFirst] = useState<Asked<DesignList> | null>(null);
  useEffect(() => {
    let alive = true;
    void listDesigns({}).then((r) => alive && setFirst(r));
    // a shelf that takes this long to answer does not keep the plants waiting; if it answers later, it is shown
    const slow = window.setTimeout(() => setFirst((f) => f ?? { ok: false, status: 0 }), 5000);
    return () => {
      alive = false;
      window.clearTimeout(slow);
    };
  }, []);
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const named = TABS.find((t) => t.id === params.get("tab"))?.id;
  const waiting = !named && !first;
  const tab: Tab = named ?? (!first || (first.ok && first.data.total > 0) ? "designs" : "plants");

  const filters = useMemo<Filters>(
    () => ({
      get: (name) => params.get(name) ?? "",
      set: (patch) => {
        const p = new URLSearchParams(window.location.search);
        p.set("tab", tab);
        for (const [k, v] of Object.entries(patch)) {
          if (v) p.set(k, v);
          else p.delete(k);
        }
        navigate(`${location}?${p.toString()}`, { replace: true });
      },
    }),
    [params, tab, location, navigate],
  );
  // the climate you live in goes with you from tab to tab; what you were looking for in one stays behind
  const pick = useCallback(
    (t: Tab) => {
      const climate = params.get("climate");
      navigate(`${location}?tab=${t}${climate ? `&climate=${encodeURIComponent(climate)}` : ""}`, { replace: true });
    },
    [location, navigate, params],
  );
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
    <div className="mpe wr wr-door sd sd-lib">
      <div className="sd-dawn" aria-hidden="true">
        <picture>
          <source media="(min-width: 768px)" srcSet="/images/paintings/golden-full.avif" type="image/avif" />
          <source media="(min-width: 768px)" srcSet="/images/paintings/golden-full.webp" type="image/webp" />
          <source srcSet="/images/paintings/golden-mobile.avif" type="image/avif" />
          <img src="/images/paintings/golden-mobile.webp" alt="" width={720} height={2747} decoding="async" />
        </picture>
      </div>
      <div className="ex-wrap sd-page">
        <header className="ex-card sd-title sd-lib-head">
          <span className="jr-tape" aria-hidden="true" />
          <div>
            <p className="jr-eyebrow">
              <Link href="/space" className="sd-up">
                Part of Space of Love
              </Link>
            </p>
            <h1 className="mpe-display sd-h1">
              The shared <span className="mpe-gold-text">library</span>
            </h1>
            <p className="sd-text">One library across every design, so we can all learn from each other: what others have shared, which plants work in which climates, and which helpers a tree likes to have at its foot.</p>
          </div>
          <div className="sd-shelf">
            <Link href="/games/wedding/sample/design" className="sd-book">
              <img src="/images/space/sample-land-sm.webp" width={640} height={506} alt={SPACE.landAlt} decoding="async" />
              <span>a sample, to walk through</span>
            </Link>
            <div className="sd-place">
              <p>Your land could stand here.</p>
              <Link href="/space#ways" className="mpe-link mpe-link-solo">
                Begin a design
              </Link>
            </div>
          </div>
        </header>

        <div className="sd-cabinet" data-waiting={waiting || undefined}>
          <div className="sd-tabs">
            <div ref={row} onScroll={readEdges} role="tablist" aria-label="The shared library">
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
                >
                  {t.label}
                </button>
              ))}
            </div>
            {edges.left ? <div aria-hidden className="sd-edge is-left" /> : null}
            {edges.right ? <div aria-hidden className="sd-edge is-right" /> : null}
          </div>
          <div role="tabpanel" id={`lib-panel-${tab}`} aria-labelledby={`lib-tab-${tab}`} tabIndex={0} className="sd-panel">
            {tab === "designs" ? (
              <Designs f={filters} first={first} onPlants={() => pick("plants")} />
            ) : tab === "plants" ? (
              <Plants f={filters} />
            ) : tab === "guilds" ? (
              <Guilds f={filters} />
            ) : tab === "settlements" ? (
              <>
                <SettlementsTab />
                <ButtonRow className="mt-6">
                  <Button href="/space/settlement/new" variant="outline">
                    Begin a settlement
                  </Button>
                </ButtonRow>
              </>
            ) : (
              <Wild f={filters} />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
