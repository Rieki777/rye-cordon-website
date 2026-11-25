/** @jsxRuntime automatic @jsxImportSource react */
/*
 * /space/d/:id: one design that its people chose to share with everyone.
 * Public and indexable. It shows only the public copy: the title, the words
 * and the signature, the climate, zone, ecoregion and size, the map (read
 * only, with the ground picture when they shared it), the key, and the plants
 * by layer. Nobody can edit or claim anything here. From it you can start your
 * own design from this one, or tell Rye something is wrong. Every word of the
 * page is drawn as plain text.
 */

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useParams } from "wouter";
import { Button, ButtonRow, Card, Chip, Eyebrow, Notice, Segmented, TextArea } from "@/components/wedding/kit";
import LandMap from "@/components/wedding/map/LandMap";
import MapFrame from "@/components/wedding/map/MapFrame";
import MapKey from "@/components/wedding/map/MapKey";
import { COMMONS_ID, planOfPublic, type PublicDesign } from "@shared/wedding/commons";
import { areaWords, itemName } from "@shared/wedding/geometry";
import { layerOf } from "@shared/wedding/land";
import { LIBRARY_CREDIT } from "@shared/wedding/library";
import { LAYERS, ROLE_KIND, type Layer, type Years } from "@shared/wedding/types";
import { getDesign, pictureUrl, reportDesign } from "./commonsApi";
import "@/styles/wedding.css";

const COMPASS_WORD: Record<string, string> = { N: "north", NE: "northeast", E: "east", SE: "southeast", S: "south", SW: "southwest", W: "west", NW: "northwest" };

/** The page's own title and description, and a noindex when there is nothing to show. */
function useHead(title: string, description: string, hide: boolean) {
  useEffect(() => {
    const before = document.title;
    document.title = title;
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
      document.title = before;
      if (was !== null) desc?.setAttribute("content", was);
      robots?.remove();
    };
  }, [title, description, hide]);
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

  const byLayer = useMemo(() => {
    const out = new Map<Layer, Map<string, number>>();
    if (!design) return out;
    for (const it of planOfPublic(design).items) {
      if (ROLE_KIND[it.role] !== "plant") continue;
      const layer = layerOf(it);
      if (!layer) continue;
      const name = it.label.trim() || itemName(it);
      const m = out.get(layer) ?? new Map<string, number>();
      m.set(name, (m.get(name) ?? 0) + it.qty);
      out.set(layer, m);
    }
    return out;
  }, [design]);

  useHead(
    design ? `${design.title} | Space of Love` : got.state === "gone" ? "No shared design here | Space of Love" : "A shared design | Space of Love",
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

  const shell = (children: ReactNode) => (
    <div className="wr min-h-screen pt-24 md:pt-28">
      <div className="mx-auto w-full max-w-[52rem] px-4 pb-16">{children}</div>
    </div>
  );

  if (got.state === "loading") return shell(<p className="wr-hint">One moment, while the design is found.</p>);
  if (got.state === "gone" || got.state === "offline" || !design || !plan) {
    return shell(
      <>
        <Eyebrow>Space of Love</Eyebrow>
        <h1 className="wr-title">{got.state === "offline" ? "I could not reach the library" : "This design is not here"}</h1>
        <p className="wr-lead">
          {got.state === "offline"
            ? "Check your connection and try again in a moment."
            : "Its people may have made it private again, or the address may be wrong. Everything in the shared library is shared by choice, and can be taken back at any time."}
        </p>
        <ButtonRow className="mt-6">
          <Button href="/space/library">Look in the shared library</Button>
          <Button href="/space" variant="quiet">
            Space of Love
          </Button>
        </ButtonRow>
      </>,
    );
  }

  const land = design.land;
  const hasOpenPlants = design.items.some((i) => i.plantId?.startsWith("pp-"));
  const ground = design.picture ? pictureUrl(design.id) : null;
  const layersShown = LAYERS.filter((l) => byLayer.has(l.id));
  const wind = land.windFrom ? COMPASS_WORD[land.windFrom] : null;

  return shell(
    <>
      <Link href="/space/library" className="wr-btn wr-btn-quiet -ml-3">
        The shared library
      </Link>
      <header className="mt-2">
        <Eyebrow>{design.kind === "land" ? "A land design, shared" : "A design from a wedding, shared"}</Eyebrow>
        <h1 className="wr-title">{design.title}</h1>
        {design.by ? <p className="wr-hint mt-1">Signed by {design.by}</p> : null}
        {design.about ? <p className="wr-lead whitespace-pre-line">{design.about}</p> : null}
        <div className="mt-3 flex flex-wrap gap-2" aria-label="About this land">
          <Chip tone="forest">{`${land.climate} climate`}</Chip>
          {land.zone !== undefined ? <Chip>{`Hardiness zone ${land.zone}`}</Chip> : null}
          {land.ecoregion ? <Chip>{land.ecoregion}</Chip> : null}
          <Chip>{areaWords(design.counts.areaM2)}</Chip>
          <Chip>{`${design.counts.plants} ${design.counts.plants === 1 ? "plant" : "plants"}`}</Chip>
          <Chip>{`${design.counts.layers.length} of 9 layers`}</Chip>
        </div>
      </header>

      <section aria-labelledby="sd-map" className="mt-8">
        <h2 id="sd-map" className="m-0 text-[1.4rem] font-medium">
          The map
        </h2>
        <p className="wr-hint mt-1">
          {design.kind === "land" ? "This is the whole design." : "Only the land is shared. Nothing of the wedding or its people is here."} Pinch or use the buttons to look closer.
          {wind ? ` The wind comes mostly from the ${wind}.` : ""}
        </p>
        <Segmented
          label="Show it as it grows"
          className="mt-3"
          value={years}
          onChange={(v) => setYears(v)}
          options={[
            { value: "0", label: "Today" },
            { value: "5", label: "In 5 years" },
            { value: "20", label: "In 20 years" },
          ]}
        />
        <div className="mt-3 overflow-hidden rounded-2xl border border-[var(--wr-line)] bg-[var(--wr-card)]">
          <MapFrame plan={plan}>
            <LandMap
              plan={plan}
              season="summer"
              years={Number(years) as Years}
              ground={ground}
              showLabels={design.items.length <= 40}
              label={`${design.title}: a map of the land seen from above, with ${design.counts.plants} plants and the places on it`}
            />
          </MapFrame>
        </div>
        <MapKey plan={plan} ground={ground} show={{ spots: false }} className="mt-3" />
        {ground ? <p className="wr-hint mt-2">The picture under the map was shared by its people.</p> : null}
      </section>

      <section aria-labelledby="sd-plants" className="mt-10">
        <h2 id="sd-plants" className="m-0 text-[1.4rem] font-medium">
          The plants, by layer
        </h2>
        {layersShown.length ? (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {layersShown.map((l) => {
              const names = Array.from(byLayer.get(l.id) ?? []);
              const total = names.reduce((n, [, q]) => n + q, 0);
              return (
                <Card key={l.id} as="section" aria-label={`${l.name}, ${total}`}>
                  <h3 className="m-0 text-[1.1rem] font-semibold">
                    {l.name} <span className="wr-hint">({total})</span>
                  </h3>
                  <ul className="mb-0 mt-2 list-none space-y-1 p-0 text-[1rem]">
                    {names.map(([name, qty]) => (
                      <li key={name}>
                        {name}
                        {qty > 1 ? <span className="text-[var(--wr-soft)]">{` × ${qty}`}</span> : null}
                      </li>
                    ))}
                  </ul>
                </Card>
              );
            })}
          </div>
        ) : (
          <p className="wr-hint mt-2">No plants have been placed on this design yet.</p>
        )}
        {hasOpenPlants ? <p className="wr-hint mt-3">{LIBRARY_CREDIT}.</p> : null}
      </section>

      <section aria-labelledby="sd-next" className="mt-10">
        <h2 id="sd-next" className="m-0 text-[1.4rem] font-medium">
          Make it yours
        </h2>
        <p className="wr-hint mt-1">Your copy starts with this land and these plants. It is private, and yours to change however you like.</p>
        <ButtonRow className="mt-3">
          <Button href={`/w/new?way=land&from=${encodeURIComponent(design.id)}`} size="large">
            Start my own from this design
          </Button>
          <Button variant="quiet" onClick={() => setReporting((v) => !v)} aria-expanded={reporting}>
            Report this design
          </Button>
        </ButtonRow>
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
                {reported === "failed" ? <p className="wr-error mt-2">That did not go through. Try again in a moment.</p> : null}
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

      <p className="mt-10 text-[0.95rem] text-[var(--wr-soft)]">
        Shared by its people on {new Date(design.sharedAt).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })}
        {design.renewedAt !== design.sharedAt ? `, renewed ${new Date(design.renewedAt).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })}` : ""}. It is a copy made at that moment. It does not follow their later changes unless they renew it.
      </p>
    </>,
  );
}
