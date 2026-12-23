/** @jsxRuntime automatic @jsxImportSource react */
/*
 * /space/d/:id: one design that its people chose to share with everyone.
 * Public and indexable. It shows only the public copy: the title, the words
 * and the signature, what the land is like, and beside them the map (read
 * only, with the ground picture when they shared it), growing from today to
 * twenty years on. Then what grows there: each kind of plant once, with how
 * many of it, and one press away the place where each one stands. Nobody can
 * edit or claim anything here. From it you can start your own design, or tell
 * Rye something is wrong. Every word a person typed is drawn as plain text.
 */

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Link, useParams } from "wouter";
import { Button, ButtonRow, Card, Notice, Segmented, TextArea, cap } from "@/components/wedding/kit";
import { CrownIcon } from "@/components/wedding/map";
import LandMap from "@/components/wedding/map/LandMap";
import MapFrame from "@/components/wedding/map/MapFrame";
import MapKey from "@/components/wedding/map/MapKey";
import { COMMONS_ID, planOfPublic, type PublicDesign } from "@shared/wedding/commons";
import { areaWords, itemName } from "@shared/wedding/geometry";
import { layerOf } from "@shared/wedding/land";
import { plantById } from "@shared/wedding/plants";
import { gardenWords } from "@shared/wedding/polyculture";
import { LIBRARY_CREDIT } from "@shared/wedding/library";
import { DEFAULT_GARDEN_STYLE, LAYERS, ROLE_KIND, type Climate, type Item, type Layer, type Years } from "@shared/wedding/types";
import { getDesign, pictureUrl, reportDesign } from "./commonsApi";
import TakeIntoWedding from "@/components/wedding/journey/TakeIntoWedding";
import "@/styles/journal.css";
import "@/styles/wedding.css";

const COMPASS_WORD: Record<string, string> = { N: "north", NE: "northeast", E: "east", SE: "southeast", S: "south", SW: "southwest", W: "west", NW: "northwest" };
/** the climate as the library's menu says it */
const CLIMATE_WORD: Record<Climate, string> = { cold: "Cold", temperate: "Temperate", mediterranean: "Mediterranean", subtropical: "Subtropical", tropical: "Tropical", arid: "Dry" };
const num = (n: number) => n.toLocaleString("en-US");
const dayOf = (iso: string) => new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });

/* ---------------- what grows on it ---------------- */

interface Kind {
  key: string;
  name: string;
  plantId?: string;
  /** how many of it stand on the land */
  n: number;
}
interface Growing {
  /** each kind of plant once, the most first */
  kinds: Kind[];
  /** the same plants as their people placed them: "The birches along the north fence", 10 */
  placed: [string, number][];
  total: number;
}

/** The plants on a design, layer by layer. A plant is known by its kind: the library's, one from the wider catalogue by its own name, or what it was placed as. */
function growingOn(items: Item[]): Map<Layer, Growing> {
  const out = new Map<Layer, { kinds: Map<string, Kind>; placed: Map<string, number>; total: number }>();
  for (const it of items) {
    const layer = ROLE_KIND[it.role] === "plant" ? layerOf(it) : undefined;
    if (!layer) continue;
    const n = Math.max(1, Math.round(it.qty));
    const here = out.get(layer) ?? { kinds: new Map<string, Kind>(), placed: new Map<string, number>(), total: 0 };
    const name = itemName(it);
    const key = plantById(it.plantId) ? it.plantId! : name;
    const kind = here.kinds.get(key) ?? { key, name, plantId: it.plantId, n: 0 };
    here.kinds.set(key, { ...kind, n: kind.n + n });
    const as = it.label.trim() || name;
    here.placed.set(as, (here.placed.get(as) ?? 0) + n);
    here.total += n;
    out.set(layer, here);
  }
  const done = new Map<Layer, Growing>();
  out.forEach((g, l) => done.set(l, { kinds: Array.from(g.kinds.values()).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)), placed: Array.from(g.placed), total: g.total }));
  return done;
}

/** Each garden, with what is blended in it by layer. */
function gardensOn(items: PublicDesign["items"]) {
  return items
    .filter((i) => i.role === "garden" && i.mix?.length)
    .map((g, k) => {
      const by = new Map<Layer, string[]>();
      for (const id of g.mix ?? []) {
        const p = plantById(id);
        if (p) by.set(p.layer, [...(by.get(p.layer) ?? []), p.name]);
      }
      const layers = LAYERS.filter((l) => by.has(l.id)).map((l) => ({ id: l.id, name: l.name, plants: (by.get(l.id) ?? []).sort((a, b) => a.localeCompare(b)) }));
      const total = layers.reduce((n, l) => n + l.plants.length, 0);
      return { key: `${k}-${g.label}`, label: g.label.trim() || "A garden", style: gardenWords(g.style ?? DEFAULT_GARDEN_STYLE).name, layers, total };
    })
    .filter((g) => g.total > 0);
}

/** The page's own title and description, and a noindex when there is nothing to show. */
function useHead(title: string, description: string, hide: boolean) {
  useEffect(() => {
    const before = document.title;
    document.title = title;
    // the site's layout sets its own title after this runs, so set it once more when that is done
    let live = true;
    queueMicrotask(() => {
      if (live) document.title = title;
    });
    const desc = document.querySelector('meta[name="description"]');
    const was = desc?.getAttribute("content") ?? null;
    desc?.setAttribute("content", description);
    let robots: HTMLMetaElement | null = null;
    if (hide) {
      robots = document.createElement("meta");
      robots.name = "robots";
      robots.content = "noindex";
      document.head.appendChild(robots);
    }
    return () => {
      live = false;
      document.title = before;
      if (was !== null) desc?.setAttribute("content", was);
      robots?.remove();
    };
  }, [title, description, hide]);
}

/** The page's ground: the library's own gardens behind the title, then paper. */
function Paper({ children }: { children: ReactNode }) {
  return (
    <div className="mpe wr wr-door sd sd-lib sd-shared">
      <div className="sd-dawn" aria-hidden="true">
        <picture>
          <source media="(min-width: 768px)" srcSet="/images/paintings/golden-full.avif" type="image/avif" />
          <source media="(min-width: 768px)" srcSet="/images/paintings/golden-full.webp" type="image/webp" />
          <source srcSet="/images/paintings/golden-mobile.avif" type="image/avif" />
          <img src="/images/paintings/golden-mobile.webp" alt="" width={720} height={2747} decoding="async" />
        </picture>
      </div>
      <div className="ex-wrap sd-page">{children}</div>
    </div>
  );
}

function Title({ children, status }: { children: ReactNode; status?: boolean }) {
  return (
    <header className="ex-card sd-title" role={status ? "status" : undefined}>
      <span className="jr-tape" aria-hidden="true" />
      <p className="jr-eyebrow">
        <Link href="/space/library" className="sd-up">
          The shared library
        </Link>
      </p>
      {children}
    </header>
  );
}

type Loaded = { state: "loading" } | { state: "gone" } | { state: "offline" } | { state: "ok"; design: PublicDesign };

export default function SharedDesign() {
  const { id = "" } = useParams<{ id: string }>();
  const [got, setGot] = useState<Loaded>({ state: "loading" });
  const [years, setYears] = useState<"0" | "5" | "20">("5");
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState("");
  const [reported, setReported] = useState<"" | "sending" | "sent" | "failed">("");

  useEffect(() => {
    let alive = true;
    setGot({ state: "loading" });
    if (!COMMONS_ID.test(id)) {
      setGot({ state: "gone" });
      return;
    }
    void getDesign(id).then((r) => {
      if (!alive) return;
      if (r.ok) setGot({ state: "ok", design: r.data });
      else setGot({ state: r.status === 404 ? "gone" : "offline" });
    });
    return () => {
      alive = false;
    };
  }, [id]);

  const design = got.state === "ok" ? got.design : null;
  const plan = useMemo(() => (design ? planOfPublic(design) : null), [design]);
  const growing = useMemo(() => (plan ? growingOn(plan.items) : new Map<Layer, Growing>()), [plan]);
  const gardens = useMemo(() => (design ? gardensOn(design.items) : []), [design]);

  useHead(
    design ? `${design.title} · Space of Love` : got.state === "gone" ? "No shared design here · Space of Love" : "A shared design · Space of Love",
    design
      ? `${design.about ? `${design.about.slice(0, 150)} ` : ""}A land design shared in Space of Love on multiplayer.earth.`
      : "A land design shared in Space of Love on multiplayer.earth.",
    got.state === "gone",
  );

  async function send() {
    setReported("sending");
    const r = await reportDesign(id, reason);
    setReported(r.ok ? "sent" : "failed");
  }

  if (got.state === "loading") {
    return (
      <Paper>
        <Title status>
          <h1 className="mpe-display sd-h1">One moment</h1>
          <p className="sd-text">I am finding the design.</p>
        </Title>
      </Paper>
    );
  }
  if (got.state === "gone" || got.state === "offline" || !design || !plan) {
    return (
      <Paper>
        <Title>
          <h1 className="mpe-display sd-h1">{got.state === "offline" ? "I could not reach the library" : "This design is not here"}</h1>
          <p className="sd-text">
            {got.state === "offline"
              ? "Check your connection and try again in a moment."
              : "Its people may have made it private again, or the address may be wrong. Everything in the shared library is shared by choice, and can be taken back at any time."}
          </p>
          <ButtonRow className="mt-6">
            <Button href="/space/library">Look in the shared library</Button>
            <Button href="/space" variant="outline">
              Back to Space of Love
            </Button>
          </ButtonRow>
        </Title>
      </Paper>
    );
  }

  const land = design.land;
  const ground = design.picture ? pictureUrl(design.id) : null;
  const layers = LAYERS.filter((l) => growing.has(l.id));
  // the layers this page names, in the beds as well as on the open land: the number up here is the one a reader can count below
  const inAll = LAYERS.filter((l) => growing.has(l.id) || gardens.some((g) => g.layers.some((x) => x.id === l.id))).length;
  const wind = land.windFrom ? COMPASS_WORD[land.windFrom] : null;
  const facts: [string, string][] = [
    ...(design.kind === "land" ? [] : [["Kind", "A design from a wedding, shared by its people"] as [string, string]]),
    ["Size", areaWords(design.counts.areaM2)],
    ["Climate", `${CLIMATE_WORD[land.climate]}${land.zone !== undefined ? `, zone ${land.zone}` : ""}`],
    ...(land.ecoregion ? [["Ecoregion", land.ecoregion] as [string, string]] : []),
    ...(wind ? [["Wind", `Mostly from the ${wind}`] as [string, string]] : []),
    ["Growing", design.counts.plants || inAll ? `${num(design.counts.plants)} ${design.counts.plants === 1 ? "plant" : "plants"}, ${inAll}\u00a0of\u00a09\u00a0layers` : "Nothing planted yet"],
  ];
  const mine = `/w/new?way=land&from=${encodeURIComponent(design.id)}`;

  return (
    <Paper>
      <div className="sd-first">
        <Title>
          <h1 className="mpe-display sd-h1">{design.title}</h1>
          {design.by ? <p className="jr-hand sd-signed">Signed by {design.by}</p> : null}
          {design.about ? <p className="sd-text whitespace-pre-line">{design.about}</p> : null}
          <dl className="sd-of" aria-label="About this land">
            {facts.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </Title>

        <section aria-labelledby="sd-map" className="sd-see">
          <h2 id="sd-map" className="sr-only">
            The map
          </h2>
          <div className="sd-frame">
            <MapFrame plan={plan}>
              <LandMap
                plan={plan}
                season="summer"
                years={Number(years) as Years}
                ground={ground}
                showLabels={design.items.length <= 40}
                label={`${design.title}: a map of the land seen from above, with ${num(design.counts.plants)} plants and the places on it`}
              />
            </MapFrame>
          </div>
          <Segmented
            label="Show it as it grows"
            className="sd-grow"
            value={years}
            onChange={(v) => setYears(v)}
            options={[
              { value: "0", label: "Today" },
              { value: "5", label: "In 5 years" },
              { value: "20", label: "In 20 years" },
            ]}
          />
          <details className="wr-fold">
            <summary>
              What the marks on the map mean
              <ChevronDown aria-hidden="true" />
            </summary>
            <MapKey plan={plan} ground={ground} show={{ spots: false }} className="pb-4" />
          </details>
        </section>

        <div className="sd-take">
          <Button href={mine} size="large">
            Start my own from this design
          </Button>
          <p className="sd-note">Your copy starts with this land and these plants. It is private, and yours to change however you like.</p>
        </div>
      </div>

      <section aria-labelledby="sd-plants" className="sd-part">
        <h2 id="sd-plants" className="mpe-display jr-h2">
          The plants, by layer
        </h2>
        {layers.length ? (
          <>
            <p className="sd-sub">Every kind that grows here, and how many of it. A name opens that plant in the shared library.</p>
            <div className="sd-layers">
              {layers.map((l) => {
                const g = growing.get(l.id)!;
                return (
                  <div key={l.id} className="sd-layer">
                    <h3 className="jr-h3">
                      {l.name} <span className="sd-count">{num(g.total)}</span>
                    </h3>
                    <ul className="sd-kinds">
                      {g.kinds.map((k) => {
                        const known = plantById(k.plantId);
                        return (
                          <li key={k.key}>
                            <CrownIcon plantId={k.plantId} layer={l.id} size={34} />
                            {known ? <Link href={`/space/library?tab=plants&q=${encodeURIComponent(known.name)}`}>{cap(known.name)}</Link> : <span>{cap(k.name)}</span>}
                            <b>{num(k.n)}</b>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </div>
            <details className="wr-fold sd-where">
              <summary>
                Where each one stands
                <ChevronDown aria-hidden="true" />
              </summary>
              {layers.map((l) => (
                <div key={l.id} className="sd-placed">
                  <h3>{l.name}</h3>
                  <ul>
                    {growing.get(l.id)!.placed.map(([name, n]) => (
                      <li key={name}>
                        {cap(name)}
                        {n > 1 ? `,\u00a0${num(n)}` : ""}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </details>
          </>
        ) : (
          <p className="sd-sub">No plants have been placed on this design yet.</p>
        )}
        {design.items.some((i) => i.plantId?.startsWith("pp-")) ? <p className="wr-hint mt-3">{LIBRARY_CREDIT}.</p> : null}
      </section>

      {gardens.length ? (
        <section aria-labelledby="sd-gardens" className="sd-part">
          <h2 id="sd-gardens" className="mpe-display jr-h2">
            What grows in the gardens
          </h2>
          <div className="sd-beds">
            {gardens.map((g) => (
              <div key={g.key} className="sd-layer">
                <h3 className="jr-h3">{cap(g.label)}</h3>
                <p>
                  {g.style}, {g.total} {g.total === 1 ? "kind" : "kinds"}
                </p>
                <ul>
                  {g.layers.map((l) => (
                    <li key={l.id}>
                      <strong>{l.name}:</strong> {l.plants.join(", ")}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section aria-labelledby="sd-next" className="ex-card sd-began">
        <h2 id="sd-next" className="mpe-display jr-h2">
          Make it yours
        </h2>
        <p>A copy of this land and its plants, private to you from the first moment.</p>
        <ButtonRow className="mt-5">
          <Button href={mine}>Start my own from it</Button>
        </ButtonRow>
        <TakeIntoWedding design={design} />
      </section>

      <section aria-label="About this copy" className="sd-copy">
        <p>
          Shared by its people on {dayOf(design.sharedAt)}
          {design.renewedAt !== design.sharedAt ? `, renewed ${dayOf(design.renewedAt)}` : ""}. It is a copy made at that moment, and it does not follow their later changes unless they renew it.{ground ? " The picture under the map was shared by its people." : ""}
        </p>
        {design.kind === "land" ? null : <p>Only the land is shared. Nothing of the wedding or its people is here.</p>}
        <Button variant="quiet" onClick={() => setReporting((v) => !v)} aria-expanded={reporting}>
          Report this design
        </Button>
        {reporting ? (
          <Card className="mt-3">
            {reported === "sent" ? (
              <Notice tone="good" title="Thank you">
                <p className="m-0">I read every report. Nothing is taken down by a report alone, and I will look at this one.</p>
              </Notice>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (reason.trim()) void send();
                }}
              >
                <TextArea
                  label="What is wrong with this design?"
                  hint="A few words is enough. Please do not include anyone's private details."
                  value={reason}
                  maxLength={600}
                  rows={3}
                  onChange={(e) => setReason(e.target.value)}
                />
                {reported === "failed" ? (
                  <p className="wr-error mt-2" role="alert">
                    That did not go through. Try again in a moment.
                  </p>
                ) : null}
                <ButtonRow className="mt-2">
                  <Button type="submit" variant="outline" disabled={!reason.trim() || reported === "sending"}>
                    {reported === "sending" ? "Sending" : "Send the report"}
                  </Button>
                </ButtonRow>
              </form>
            )}
          </Card>
        ) : null}
      </section>
    </Paper>
  );
}
